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
      <form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit(submit)}>
        {errors.workloads?.root?.message && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{errors.workloads.root.message}</p>}
        {fields.map((field, index) => (
          <WorkloadCard key={field.fieldKey} index={index} count={fields.length} onRemove={() => { remove(index); setSubmitMessage(""); }} onDuplicate={() => duplicate(index)} />
        ))}
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-6 sm:flex-row sm:items-center">
          <button type="button" onClick={add} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"><Plus size={17} aria-hidden="true" />Add workload</button>
          <button type="button" onClick={resetAll} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-emerald-700"><RotateCcw size={16} aria-hidden="true" />Reset all</button>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <button type="submit" disabled={!hydrated || isSubmitting} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"><Sparkles size={17} aria-hidden="true" />Calculate savings</button>
          {submitMessage && <p role="status" aria-live="polite" className="max-w-xl text-sm text-emerald-900">{submitMessage}</p>}
          <p className="text-xs text-slate-500">Calculation validates and prepares your inputs. No savings estimate is generated yet.</p>
        </div>
      </form>
    </FormProvider>
  );
}
