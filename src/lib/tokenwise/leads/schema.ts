import { z } from "zod";
import { workloadSchema, workloadsSchema } from "../workload-schema";

export const SPEND_BANDS = ["under-100", "100-999", "1000-9999", "10000-plus", "undisclosed"] as const;
export const LEAD_INTENTS = ["consultation", "save-report", "price-drop"] as const;
export type LeadIntent = (typeof LEAD_INTENTS)[number];

export function leadIntentForSavings(savings: number): LeadIntent {
  if (!Number.isFinite(savings) || savings < 0) throw new Error("Invalid savings");
  return savings > 1000 ? "consultation" : savings < 50 ? "price-drop" : "save-report";
}

const optionalText = (max: number) => z.string().trim().max(max).optional()
  .transform((value) => value || undefined);
// Reject extra workload fields, including client-supplied financial results.
const strictWorkload = z.strictObject(workloadSchema.shape);
const workloads = z.array(strictWorkload).min(1).max(10).transform((items, ctx) => {
  const parsed = workloadsSchema.safeParse({ workloads: items.map((item, index) => ({ ...item, id: `workload-${index + 1}` })) });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Invalid workloads." });
    return z.NEVER;
  }
  return parsed.data.workloads;
});

export const leadRequestSchema = z.strictObject({
  submissionId: z.string().uuid(),
  email: z.string().trim().toLowerCase().max(254).email(),
  company: optionalText(200),
  role: optionalText(120),
  spendBand: z.enum(SPEND_BANDS).optional(),
  intent: z.enum(LEAD_INTENTS),
  consent: z.literal(true),
  publishReport: z.boolean().default(false),
  workloads,
}).refine((value) => !value.publishReport || value.intent === "save-report", {
  message: "Publication is only available for report requests.", path: ["publishReport"],
});
export type LeadRequest = z.infer<typeof leadRequestSchema>;
