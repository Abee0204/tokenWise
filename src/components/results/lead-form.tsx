"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { SPEND_BANDS, type LeadIntent } from "@/lib/tokenwise/leads/schema";
import type { WorkloadInput } from "@/lib/tokenwise/types";
import { reportRequestFeedback } from "@/lib/tokenwise/leads/feedback";
import { createSubmissionGuard, submitLeadRequest, UNCERTAIN_SUBMISSION } from "@/lib/tokenwise/leads/submission";

const contactSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(254),
  company: z.string().trim().max(200, "Use at most 200 characters."),
  role: z.string().trim().max(120, "Use at most 120 characters."),
  spendBand: z.union([z.enum(SPEND_BANDS), z.literal("")]),
  consent: z.boolean().refine(Boolean, "Confirm your request before continuing."),
  publishReport: z.boolean(),
});
type Contact = z.infer<typeof contactSchema>;
const bandLabels = {
  "under-100": "Under $100", "100-999": "$100–$999", "1000-9999": "$1,000–$9,999",
  "10000-plus": "$10,000 or more", undisclosed: "Prefer not to say",
};
const actions: Record<LeadIntent, { button: string; consent: string; success: string }> = {
  consultation: {
    button: "Request Meterline consultation",
    consent: "I agree to share my contact details for a Meterline consultation request.",
    success: "Your consultation interest was saved. No meeting has been booked.",
  },
  "save-report": {
    button: "Request an emailed report",
    consent: "I agree to receive this optimization report by email.",
    success: "Your report request was saved.",
  },
  "price-drop": {
    button: "Register price-drop interest",
    consent: "I agree to save my contact details for price-drop notifications when available.",
    success: "Your interest was saved. Automated price monitoring and notifications are not available yet.",
  },
};

export function LeadForm({ intent, workloads }: { intent: LeadIntent; workloads: WorkloadInput[] }) {
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [submission] = useState(createSubmissionGuard);
  const { register, handleSubmit, formState: { errors } } = useForm<Contact>({
    resolver: zodResolver(contactSchema),
    defaultValues: { email: "", company: "", role: "", spendBand: "", consent: false, publishReport: false },
  });

  async function submit(values: Contact) {
    setStatus("idle");
    const payload = {
        email: values.email, company: values.company || undefined, role: values.role || undefined,
        spendBand: values.spendBand || undefined, consent: true, intent, workloads,
        publishReport: intent === "save-report" && values.publishReport,
    };
    const id = submission.begin(JSON.stringify(payload));
    if (!id) return;
    setPending(true);
    try {
      const result = await submitLeadRequest(payload, id);
      if (result.kind === "saved") {
        setMessage(intent !== "save-report" ? actions[intent].success : reportRequestFeedback(result.emailStatus));
        setStatus("saved");
        return;
      }
      setMessage(result.kind === "failure" ? result.message : UNCERTAIN_SUBMISSION);
      setStatus("error");
    } catch {
      setMessage(UNCERTAIN_SUBMISSION);
      setStatus("error");
    } finally { submission.end(); setPending(false); }
  }

  if (status === "saved") return <p className="lead-feedback" role="status">{message}</p>;
  return (
    <form className="lead-form" onSubmit={(event) => { void handleSubmit(submit)(event); }} noValidate>
      <p className="lead-privacy">Your email is used only for this request. Optional details help us understand your needs. No marketing subscription is added.</p>
      <div className="lead-fields">
        <label>Email address <span aria-hidden="true">*</span>
          <input type="email" autoComplete="email" maxLength={254} aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "lead-email-error" : undefined} {...register("email")} />
          {errors.email && <span id="lead-email-error" className="lead-error">{errors.email.message}</span>}
        </label>
        <label>Company <span className="lead-optional">Optional</span>
          <input autoComplete="organization" maxLength={200} {...register("company")} />
          {errors.company && <span className="lead-error">{errors.company.message}</span>}
        </label>
        <label>Role <span className="lead-optional">Optional</span>
          <input autoComplete="organization-title" maxLength={120} {...register("role")} />
          {errors.role && <span className="lead-error">{errors.role.message}</span>}
        </label>
        <label>Monthly AI spend <span className="lead-optional">Optional</span>
          <select {...register("spendBand")}>
            <option value="">Select a range</option>
            {SPEND_BANDS.map((band) => <option key={band} value={band}>{bandLabels[band]}</option>)}
          </select>
        </label>
      </div>
      <label className="lead-consent">
        <input type="checkbox" aria-invalid={!!errors.consent}
          aria-describedby={errors.consent ? "lead-consent-error" : undefined} {...register("consent")} />
        <span>{actions[intent].consent}</span>
      </label>
      {intent === "save-report" && <div>
        <label className="lead-consent">
          <input type="checkbox" aria-describedby="lead-publication-help" {...register("publishReport")} />
          <span>Include a shareable report link in my email.</span>
        </label>
        <p id="lead-publication-help" className="lead-privacy">Anyone with this link can view your optimization report. Your email address and company details will not be included.</p>
      </div>}
      {errors.consent && <span id="lead-consent-error" className="lead-error">{errors.consent.message}</span>}
      <button type="submit" className="report-print-button" disabled={pending}>
        {pending ? "Saving request…" : actions[intent].button}
      </button>
      {status === "error" && <p className="lead-error" role="alert">{message}</p>}
    </form>
  );
}
