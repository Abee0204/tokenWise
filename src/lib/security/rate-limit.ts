import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { getSupabaseAdmin } from "../supabase/server";

// SQL enforces the same policies. Change both in a versioned migration.
export const RATE_LIMIT_POLICIES = {
  gemini_intake: { limit: 5, windowSeconds: 600 },
  lead_capture: { limit: 3, windowSeconds: 3600 },
  report_creation: { limit: 10, windowSeconds: 3600 },
} as const;
export type RateLimitScope = keyof typeof RATE_LIMIT_POLICIES;
export type RateLimitDecision = {
  allowed: boolean; remaining: number; resetAt: string; retryAfterSeconds: number;
};

export function normalizeIp(value: string | null): string | null {
  if (!value || value.length > 64 || value.includes("%") || value.includes(",")) return null;
  const ip = value.trim();
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return null;
  try {
    const canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1);
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
    if (mapped) {
      const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
      return [high >> 8, high & 255, low >> 8, low & 255].join(".");
    }
    return canonical;
  } catch {
    return null;
  }
}

type Environment = Record<string, string | undefined>;
export function resolveClientIp(request: Request, env: Environment): string | null {
  if (env.VERCEL === "1") {
    // Vercel overwrites this header at its edge. Never accept a forwarded chain.
    return normalizeIp(request.headers.get("x-vercel-forwarded-for"));
  }
  if (env.NODE_ENV !== "development") return null;
  try {
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    const hostUrl = new URL(`${url.protocol}//${host}`);
    const loopback = (name: string) => ["localhost", "127.0.0.1", "[::1]"].includes(name.toLowerCase());
    if (!loopback(url.hostname) || !loopback(hostUrl.hostname) || hostUrl.host !== host) return null;
    // A loopback-bound dev server shares one bucket. Ignore all forwarding headers.
    return "127.0.0.1";
  } catch {
    return null;
  }
}

export function hashIp(ip: string, secret: string): string | null {
  const normalized = normalizeIp(ip);
  if (!normalized || Buffer.byteLength(secret, "utf8") < 32) return null;
  return createHmac("sha256", secret).update(`ip:v1:${normalized}`).digest("hex");
}

const decisionSchema = z.object({
  allowed: z.boolean(), remaining: z.number().int().nonnegative(),
  reset_at: z.string().refine((value) => Number.isFinite(Date.parse(value))),
  retry_after_seconds: z.number().int().positive(),
});

// Null means unavailable. Callers must fail closed before performing billable work.
export async function consumeRateLimit(
  request: Request, scope: RateLimitScope, env: Environment = process.env,
): Promise<RateLimitDecision | null> {
  const ip = resolveClientIp(request, env);
  const hash = ip && hashIp(ip, env.RATE_LIMIT_SECRET?.trim() ?? "");
  const client = getSupabaseAdmin();
  if (!hash || !client) return null;
  try {
    const { data, error } = await client.rpc("consume_rate_limit", { p_scope: scope, p_ip_hash: hash })
      .abortSignal(AbortSignal.timeout(5000));
    if (error || !Array.isArray(data) || data.length !== 1) return null;
    const parsed = decisionSchema.safeParse(data[0]);
    if (!parsed.success) return null;
    const row = parsed.data;
    if (row.remaining > RATE_LIMIT_POLICIES[scope].limit ||
      row.retry_after_seconds > RATE_LIMIT_POLICIES[scope].windowSeconds ||
      (!row.allowed && row.remaining !== 0)) return null;
    return { allowed: row.allowed, remaining: row.remaining, resetAt: row.reset_at, retryAfterSeconds: row.retry_after_seconds };
  } catch {
    return null;
  }
}
