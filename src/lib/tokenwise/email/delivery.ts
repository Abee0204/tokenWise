import "server-only";
import { Resend } from "resend";
import { z } from "zod";
import { getSupabaseAdmin } from "../../supabase/server";
import { renderReportEmail } from "./report-template";
import { sendWithBrevo } from "./brevo";

export type ReportEmailStatus = "pending" | "accepted" | "failed" | "uncertain";
type StoredStatus = ReportEmailStatus | "sending" | "awaiting_integration" | "not_requested" | "sent";
type Environment = Record<string, string | undefined>;

export function emailConfiguration(env: Environment) {
  const provider = env.EMAIL_PROVIDER?.trim() ?? "resend";
  if (provider !== "resend" && provider !== "brevo") return { kind: "invalid" } as const;
  if (provider === "brevo") {
    if (env.BREVO_ENABLED !== "true") return { kind: "disabled" } as const;
    const key = env.BREVO_API_KEY?.trim();
    const from = env.BREVO_SENDER_EMAIL?.trim();
    const senderName = env.BREVO_SENDER_NAME?.trim();
    if (!key || !/^[A-Za-z0-9_-]{10,512}$/.test(key) || !from || !z.email().safeParse(from).success ||
      !senderName || senderName.length > 100 || /[\r\n]/.test(senderName) ||
      (env.NODE_ENV === "production" && (env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
        env.BREVO_SENDER_VERIFIED !== "true")) ||
      (env.NODE_ENV !== "production" && env.NODE_ENV !== "development" && env.NODE_ENV !== "test")) {
      return { kind: "invalid" } as const;
    }
    return { kind: "ready", provider: "brevo", key, from, senderName } as const;
  }
  if (env.RESEND_ENABLED !== "true") return { kind: "disabled" } as const;
  const key = env.RESEND_API_KEY?.trim();
  const from = env.RESEND_FROM_EMAIL?.trim() ||
    (env.NODE_ENV === "development" ? "TokenWise <onboarding@resend.dev>" : "");
  const address = /^(?:[^<>\r\n]+ <([^<>\r\n]+)>|([^<>\r\n]+))$/.exec(from);
  const email = address?.[1] ?? address?.[2];
  if (!key || !/^re_[A-Za-z0-9_-]+$/.test(key) || !email || !z.email().safeParse(email).success ||
    (env.NODE_ENV === "production" && (env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
      env.RESEND_SENDER_VERIFIED !== "true")) ||
    (email.toLowerCase().endsWith("@resend.dev") && env.NODE_ENV !== "development")) {
    return { kind: "invalid" } as const;
  }
  return { kind: "ready", provider: "resend", key, from } as const;
}

export type EmailStore = {
  claim: (id: string) => Promise<boolean>;
  status: (id: string) => Promise<StoredStatus>;
  finish: (id: string, status: "accepted" | "failed" | "uncertain", messageId?: string) => Promise<void>;
};

export const emailDeliveryStore: EmailStore = {
  async claim(id) {
    const client = getSupabaseAdmin();
    if (!client) throw new Error("Unavailable");
    const { data, error } = await client.from("leads")
      .update({ email_delivery_status: "sending", email_attempted_at: new Date().toISOString() })
      .eq("id", id).eq("intent", "save-report")
      .in("email_delivery_status", ["pending", "awaiting_integration"])
      .select("id").abortSignal(AbortSignal.timeout(5000));
    if (error || !data) throw new Error("Unavailable");
    return data.length === 1;
  },
  async status(id) {
    const client = getSupabaseAdmin();
    if (!client) throw new Error("Unavailable");
    const { data, error } = await client.from("leads").select("email_delivery_status")
      .eq("id", id).abortSignal(AbortSignal.timeout(5000)).single();
    if (error || !data) throw new Error("Unavailable");
    return data.email_delivery_status;
  },
  async finish(id, status, messageId) {
    const client = getSupabaseAdmin();
    if (!client) throw new Error("Unavailable");
    const { data, error } = await client.from("leads")
      .update({ email_delivery_status: status, ...(messageId ? { resend_message_id: messageId } : {}) })
      .eq("id", id).eq("email_delivery_status", "sending").select("id").abortSignal(AbortSignal.timeout(5000));
    if (error || data?.length !== 1) throw new Error("Unavailable");
  },
};

type SendResult = { data: { id: string } | null; error: { statusCode?: number | null } | null };
type Send = (config: { key: string; from: string; provider?: "resend" | "brevo"; senderName?: string }, email: {
  to: string; subject: string; html: string; text: string; idempotencyKey: string;
}) => Promise<SendResult>;

const sendWithResend: Send = async (config, email) => {
  const resend = new Resend(config.key);
  const { data, error } = await resend.emails.send({
    from: config.from, to: email.to, subject: email.subject, html: email.html, text: email.text,
  }, { idempotencyKey: email.idempotencyKey, signal: AbortSignal.timeout(8000) });
  return { data, error };
};

const sendSelected: Send = (config, email) => config.provider === "brevo"
  ? sendWithBrevo(config, email) : sendWithResend(config, email);

// A claimed message is never automatically reclaimed after an ambiguous outcome.
export function createReportDelivery(
  storage: EmailStore = emailDeliveryStore, send: Send = sendSelected, env: Environment = process.env,
) {
  return async (id: string, recipient: string, snapshot: unknown, reportUrl?: string): Promise<ReportEmailStatus> => {
    const config = emailConfiguration(env);
    if (config.kind !== "ready") {
      try {
        const status = await storage.status(id);
        return status === "accepted" || status === "failed" || status === "uncertain" ? status :
          status === "sending" || status === "sent" ? "uncertain" : "pending";
      } catch { return "pending"; }
    }
    let message;
    try { message = renderReportEmail(snapshot, reportUrl); } catch { return "failed"; }
    try {
      if (!await storage.claim(id)) {
        const status = await storage.status(id);
        return status === "accepted" ? "accepted" : status === "failed" ? "failed" :
          status === "pending" || status === "awaiting_integration" ? "pending" : "uncertain";
      }
    } catch { return "uncertain"; }
    let outcome: "accepted" | "failed" | "uncertain" = "uncertain";
    let messageId: string | undefined;
    try {
      const result = await send(config, { to: recipient, ...message, idempotencyKey: `tokenwise-report/${id}` });
      if (result.data?.id && result.data.id.length <= 128 &&
        Array.from(result.data.id).every((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)) {
        outcome = "accepted";
        messageId = result.data.id;
      } else if (result.error?.statusCode && [400, 401, 403, 404, 422, 429].includes(result.error.statusCode)) {
        outcome = "failed";
      }
    } catch { /* A transport failure may occur after provider acceptance. */ }
    try { await storage.finish(id, outcome, messageId); } catch {
      // A sending or accepted state prevents another attempt.
      if (outcome === "accepted") console.error("Report email acceptance could not be recorded.");
      return "uncertain";
    }
    return outcome;
  };
}
