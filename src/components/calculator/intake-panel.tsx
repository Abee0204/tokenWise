"use client";

import { useEffect, useRef, useState } from "react";
import { AI_PROVIDERS, getModelsForProvider } from "@/lib/tokenwise/model-catalog";
import { QUALITY_REQUIREMENTS, TASK_TYPES, type AIProviderId } from "@/lib/tokenwise/types";
import { REVIEW_FIELDS, requestExtraction, toReviewDraft, type ReviewDraft, type ReviewField } from "@/lib/tokenwise/intake/review";
import type { IntakeExtraction } from "@/lib/tokenwise/intake/types";

const example = "Our OpenAI GPT-6.3 Astra chatbot handles 10,000 requests per month, with 1,200 input tokens and 300 output tokens per request.";
const labels: Record<ReviewField, string> = {
  providerId: "Provider", modelId: "Model", taskType: "Task type", qualityRequirement: "Quality requirement",
  monthlyRequests: "Monthly requests", averageInputTokens: "Average input tokens",
  averageOutputTokens: "Average output tokens", repeatedPrefixPercent: "Repeated prompt prefix (%)",
  batchEligiblePercent: "Can wait up to 24 hours (%)",
};

type Props = { onImport: (drafts: ReviewDraft[], mode: "append" | "replace") => boolean; onManual: () => void };

export function IntakePanel({ onImport, onManual }: Props) {
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [extraction, setExtraction] = useState<IntakeExtraction | null>(null);
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const active = useRef<AbortController | null>(null);
  const timedOut = useRef(false);

  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);

  async function extract() {
    if (active.current) return;
    if (!description.trim() || description.length > 4000) {
      setError("Enter a workload description of up to 4,000 characters.");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    timedOut.current = false;
    setPending(true);
    setError("");
    setNotice("");
    setExtraction(null);
    setDrafts([]);
    const timer = window.setTimeout(() => { timedOut.current = true; controller.abort(); }, 30_000);
    try {
      const data = await requestExtraction(description.trim(), controller.signal);
      if (controller.signal.aborted) return;
      setExtraction(data);
      setDrafts(data.workloads.map(toReviewDraft));
      setNotice(`${data.workloads.length} workload(s) ready for review.`);
    } catch (cause) {
      if (controller.signal.aborted) {
        if (timedOut.current) setError("Extraction timed out. Your calculator data is unchanged.");
      } else {
        setError(cause instanceof Error ? cause.message : "Extraction is unavailable. Use manual entry.");
      }
    } finally {
      window.clearTimeout(timer);
      if (active.current === controller) { active.current = null; setPending(false); }
    }
  }

  function cancel() {
    active.current?.abort();
    setNotice("Extraction cancelled. Your calculator data is unchanged.");
  }

  function update(index: number, field: ReviewField, value: string) {
    setDrafts((previous) => previous.map((draft, i) => {
      if (i !== index) return draft;
      const next = { ...draft, [field]: value } as ReviewDraft;
      if (field === "providerId" && (!next.providerId || !getModelsForProvider(next.providerId).some((m) => m.id === next.modelId))) {
        next.modelId = "";
      }
      return next;
    }));
  }

  return (
    <section className="intake-panel" aria-labelledby="intake-heading">
      <div className="intake-heading">
        <p className="eyebrow"><span className="eyebrow-rule" /> GEMINI EXTRACTION</p>
        <h2 id="intake-heading">Describe your workloads.</h2>
        <p>Describe your usage in your own words. Gemini extracts a draft for you to review before calculating.</p>
      </div>
      <p className="intake-note">Available in enabled local development sessions. Your description is sent to Gemini when you extract and is not saved in this browser.</p>
      <label className="form-field" htmlFor="intake-description">
        <span className="form-field-top">Workload description</span>
        <textarea id="intake-description" className="field-control intake-textarea" value={description} maxLength={4000}
          onChange={(event) => setDescription(event.target.value)} disabled={pending}
          aria-describedby="intake-count" placeholder={example} />
      </label>
      <div className="intake-tools">
        <button type="button" className="form-button" disabled={pending} onClick={() => setDescription(example)}>Use example</button>
        <span id="intake-count" className="intake-count">{description.length} / 4,000</span>
      </div>
      <div className="intake-actions">
        <button type="button" className="submit-button" disabled={pending || !description.trim()} onClick={() => void extract()}>
          {pending ? "Extracting…" : "Extract workloads"}
        </button>
        {pending && <button type="button" className="form-button" onClick={cancel}>Cancel extraction</button>}
        <button type="button" className="form-button" onClick={onManual}>Use manual entry</button>
      </div>
      <p className="intake-status" role="status" aria-live="polite">{pending ? "Extracting workloads with Gemini…" : notice}</p>
      {error && <p className="submit-error" role="alert">{error}</p>}
      {extraction && (
        <div className="intake-review">
          <h3>Review extracted workloads</h3>
          <p>Correct any values below. Unresolved fields can be completed here or in the calculator.</p>
          {extraction.assumptions.length > 0 && <div><strong>Assumptions</strong><ul>{extraction.assumptions.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          {extraction.warnings.length > 0 && <div><strong>Warnings</strong><ul>{extraction.warnings.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          {drafts.map((draft, index) => (
            <fieldset className="intake-review-item" key={index}>
              <legend>Workload {index + 1}</legend>
              <div className="workload-grid">
                {REVIEW_FIELDS.map((field) => {
                  const original = extraction.workloads[index][field];
                  const initial = toReviewDraft(extraction.workloads[index])[field];
                  const edited = String(draft[field]) !== String(initial);
                  const source = edited ? "Edited" : original.source[0].toUpperCase() + original.source.slice(1);
                  const options: { value: string; label: string }[] | null =
                    field === "providerId" ? AI_PROVIDERS.map((p) => ({ value: p.id, label: p.name })) :
                    field === "modelId" ? (draft.providerId ? getModelsForProvider(draft.providerId as AIProviderId) : []).map((m) => ({ value: m.id, label: m.displayName })) :
                    field === "taskType" ? TASK_TYPES.map((v) => ({ value: v, label: v })) :
                    field === "qualityRequirement" ? QUALITY_REQUIREMENTS.map((v) => ({ value: v, label: v })) : null;
                  return (
                    <label className="form-field" key={field}>
                      <span className="form-field-top">{labels[field]}</span>
                      {options ? (
                        <select className="field-control" value={String(draft[field])} onChange={(e) => update(index, field, e.target.value)}>
                          <option value="">Choose a value</option>
                          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      ) : (
                        <input className="field-control" type="number" min="0" step="any" value={String(draft[field])}
                          onChange={(e) => update(index, field, e.target.value)} />
                      )}
                      <span className={source === "Unresolved" ? "intake-source unresolved" : "intake-source"}>
                        {source}{!edited && original.explanation ? ` · ${original.explanation}` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <fieldset className="intake-import-choice">
            <legend>Import into calculator</legend>
            <label><input type="radio" name="import-mode" checked={mode === "append"} onChange={() => setMode("append")} /> Append to existing workloads</label>
            <label><input type="radio" name="import-mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace existing workloads</label>
          </fieldset>
          <button type="button" className="submit-button" onClick={() => onImport(drafts, mode)}>Import reviewed workloads</button>
          <p className="intake-note">Complete any unresolved fields and submit the calculator when you are ready.</p>
        </div>
      )}
    </section>
  );
}
