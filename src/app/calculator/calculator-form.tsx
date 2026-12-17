"use client";

import { useEffect, useState } from "react";
import { FormProvider, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, RotateCcw, Sparkles } from "lucide-react";
import { getDefaultModelId, isModelForProvider } from "@/lib/tokenwise/model-catalog";
import { AI_PROVIDER_IDS, QUALITY_REQUIREMENTS, TASK_TYPES } from "@/lib/tokenwise/types";
import { savedDraftSchema, STORAGE_KEY, STORAGE_VERSION, workloadsSchema, type WorkloadFormValues, type ValidatedWorkloads } from "@/lib/tokenwise/workload-schema";
import { WorkloadCard } from "@/components/calculator/workload-card";

function createWorkload(id: string) {
  return {
    id, providerId: AI_PROVIDER_IDS[0], modelId: getDefaultModelId(AI_PROVIDER_IDS[0]),
    monthlyRequests: "", averageInputTokens: "", averageOutputTokens: "",
    taskType: TASK_TYPES[0], qualityRequirement: QUALITY_REQUIREMENTS[1],
    repeatedPrefixPercent: "0", batchEligiblePercent: "0",
  };
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `workload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function CalculatorForm() {
  const [hydrated, setHydrated] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const methods = useForm<WorkloadFormValues, unknown, ValidatedWorkloads>({
    resolver: zodResolver(workloadsSchema),
    defaultValues: { workloads: [createWorkload("workload-initial")] },
    mode: "onSubmit",
  });
  const { control, handleSubmit, getValues, reset, formState: { errors, isSubmitting } } = methods;
  const { fields, append, remove, insert } = useFieldArray({ control, name: "workloads", keyName: "fieldKey" });
  const watched = useWatch({ control, name: "workloads" });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = savedDraftSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          const workloads = parsed.data.workloads.map((draft) => ({
            ...draft,
            modelId: isModelForProvider(draft.modelId, draft.providerId) ? draft.modelId : getDefaultModelId(draft.providerId),
          }));
          reset({ workloads });
        } else {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {
      try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage may be unavailable in private browsing. */ }
    }
    const hydrationTimer = window.setTimeout(() => setHydrated(true), 0);
    return () => window.clearTimeout(hydrationTimer);
  }, [reset]);

  useEffect(() => {
    if (!hydrated || !watched?.length) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, workloads: watched }));
    } catch { /* The form still works when browser storage is disabled or full. */ }
  }, [hydrated, watched]);

  function duplicate(index: number) {
    const values = getValues(`workloads.${index}`);
    insert(index + 1, { ...values, id: newId() });
    setSubmitMessage("");
  }

  function add() {
    append(createWorkload(newId()));
    setSubmitMessage("");
  }

  function resetAll() {
    if (!window.confirm("Reset all workloads and clear the saved draft on this device?")) return;
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Resetting form state still works if storage is blocked. */ }
    reset({ workloads: [createWorkload(newId())] });
    setSubmitMessage("");
  }

  function submit(validated: ValidatedWorkloads) {
    // This normalized payload is the boundary for the future deterministic cost engine.
    const workloads = validated.workloads;
    setSubmitMessage(`${workloads.length} workload${workloads.length === 1 ? "" : "s"} validated. The optimization engine is not implemented yet.`);
  }

  return (
    <FormProvider {...methods}>
      <form className="calculator-form" noValidate onSubmit={handleSubmit(submit)}>
        {errors.workloads?.root?.message && <p role="alert" className="form-root-error">{errors.workloads.root.message}</p>}
        {fields.map((field, index) => (
          <WorkloadCard key={field.fieldKey} index={index} count={fields.length} onRemove={() => { remove(index); setSubmitMessage(""); }} onDuplicate={() => duplicate(index)} />
        ))}
        <div className="workload-controls">
          <button type="button" onClick={add} className="form-button form-button-add"><Plus size={16} aria-hidden="true" />Add workload</button>
          <button type="button" onClick={resetAll} className="form-button"><RotateCcw size={15} aria-hidden="true" />Reset all</button>
        </div>
        <div className="submit-area">
          <button type="submit" disabled={!hydrated || isSubmitting} className="submit-button"><Sparkles size={16} aria-hidden="true" />Calculate savings</button>
          {submitMessage && <p role="status" aria-live="polite" className="submit-status">{submitMessage}</p>}
          <p className="submit-note">Calculation validates and prepares your inputs. No savings estimate is generated yet.</p>
        </div>
      </form>
    </FormProvider>
  );
}
