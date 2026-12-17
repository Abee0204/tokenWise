"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { FormProvider, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, RotateCcw, Sparkles } from "lucide-react";
import { getDefaultModelId, isModelForProvider } from "@/lib/tokenwise/model-catalog";
import { AI_PROVIDER_IDS, QUALITY_REQUIREMENTS, TASK_TYPES } from "@/lib/tokenwise/types";
import { savedDraftSchema, STORAGE_KEY, STORAGE_VERSION, workloadsSchema, type WorkloadFormValues, type ValidatedWorkloads } from "@/lib/tokenwise/workload-schema";
import { optimizeWorkloads, type EngineResult } from "@/lib/tokenwise/engine";
import { WorkloadCard } from "@/components/calculator/workload-card";
import { ResultsSummary } from "@/components/calculator/results-summary";

function createWorkload(id: string) {
  return {
    id, providerId: AI_PROVIDER_IDS[0], modelId: getDefaultModelId(AI_PROVIDER_IDS[0]),
    monthlyRequests: "", averageInputTokens: "", averageOutputTokens: "",
    taskType: TASK_TYPES[0], qualityRequirement: QUALITY_REQUIREMENTS[1],
    repeatedPrefixPercent: "0", batchEligiblePercent: "0",
  };
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "workload-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

export function CalculatorForm() {
  const [hydrated, setHydrated] = useState(false);
  const [engineResult, setEngineResult] = useState<EngineResult | null>(null);
  const [engineError, setEngineError] = useState("");
  const lastValues = useRef("");
  const formRef = useRef<HTMLFormElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const methods = useForm<WorkloadFormValues, unknown, ValidatedWorkloads>({
    resolver: zodResolver(workloadsSchema),
    defaultValues: { workloads: [createWorkload("workload-initial")] },
    mode: "onSubmit",
  });
  const { control, handleSubmit, getValues, reset, formState: { errors, isSubmitting } } = methods;
  const { fields, append, remove, insert } = useFieldArray({ control, name: "workloads", keyName: "fieldKey" });
  const watched = useWatch({ control, name: "workloads" });
  const parsedWatched = workloadsSchema.safeParse({ workloads: watched });
  const analyzedWorkloads = engineResult ? JSON.stringify(engineResult.workloads.map((item) => item.workload)) : "";
  const currentWorkloads = parsedWatched.success ? JSON.stringify(parsedWatched.data.workloads) : "invalid-workload-input";
  const resultIsStale = Boolean(engineResult && currentWorkloads !== analyzedWorkloads);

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

  useEffect(() => {
    if (!hydrated) return;
    const snapshot = JSON.stringify(watched);
    if (lastValues.current && snapshot !== lastValues.current) {
      setEngineError("");
    }
    lastValues.current = snapshot;
  }, [hydrated, watched]);

  function duplicate(index: number) {
    const values = getValues(`workloads.${index}`);
    insert(index + 1, { ...values, id: newId() });
    setEngineError("");
  }

  function add() {
    append(createWorkload(newId()));
    setEngineError("");
  }

  function resetAll() {
    if (!window.confirm("Reset all workloads and clear the saved draft on this device?")) return;
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Resetting form state still works if storage is blocked. */ }
    reset({ workloads: [createWorkload(newId())] });
    setEngineResult(null);
    setEngineError("");
  }

  function submit(validated: ValidatedWorkloads) {
    setEngineError("");
    try {
      setEngineResult(optimizeWorkloads(validated.workloads));
      window.requestAnimationFrame(() => {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        resultsRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      });
    } catch (error) {
      setEngineError(error instanceof Error ? error.message : "The cost estimate could not be calculated. Review the workload and try again.");
    }
  }

  function editWorkload() {
    const heading = document.getElementById("calculator-title");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    heading?.focus({ preventScroll: true });
  }

  function recalculate() {
    formRef.current?.requestSubmit();
  }

  function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    void handleSubmit(submit)(event);
  }

  return (
    <FormProvider {...methods}>
      <form id="calculator-workloads" ref={formRef} className="calculator-form" noValidate onSubmit={onFormSubmit}>
        {errors.workloads?.root?.message && <p role="alert" className="form-root-error">{errors.workloads.root.message}</p>}
        {fields.map((field, index) => (
          <WorkloadCard key={field.fieldKey} index={index} count={fields.length} onRemove={() => { remove(index); setEngineError(""); }} onDuplicate={() => duplicate(index)} />
        ))}
        <div className="workload-controls">
          <button type="button" onClick={add} className="form-button"><Plus size={16} aria-hidden="true" />Add workload</button>
          <button type="button" onClick={resetAll} className="form-button"><RotateCcw size={15} aria-hidden="true" />Reset all</button>
        </div>
        <div className="submit-area">
          <button type="submit" disabled={!hydrated || isSubmitting} className="submit-button"><Sparkles size={16} aria-hidden="true" />{engineResult ? "Recalculate savings" : "Calculate savings"}</button>
          {engineError && <p role="alert" className="submit-error">{engineError}</p>}
          <p className="submit-note">Deterministic estimates use the saved price catalog and clearly stated assumptions; no model API is called.</p>
        </div>
        {engineResult && <div ref={resultsRef}><ResultsSummary result={engineResult} stale={resultIsStale} onEdit={editWorkload} onRecalculate={recalculate} /></div>}
      </form>
    </FormProvider>
  );
}
