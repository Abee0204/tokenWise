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
import { IntakePanel } from "@/components/calculator/intake-panel";
import { isAnalysisStale, prepareImport, type ReviewDraft } from "@/lib/tokenwise/intake/review";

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
  const [inputMode, setInputMode] = useState<"manual" | "ai">("manual");
  const [importNotice, setImportNotice] = useState("");
  const lastValues = useRef("");
  const formRef = useRef<HTMLFormElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const methods = useForm<WorkloadFormValues, unknown, ValidatedWorkloads>({
    resolver: zodResolver(workloadsSchema),
    defaultValues: { workloads: [createWorkload("workload-initial")] },
    mode: "onSubmit",
  });
  const { control, handleSubmit, getValues, reset, formState: { errors, isSubmitting } } = methods;
  const { fields, append, remove, insert, replace } = useFieldArray({ control, name: "workloads", keyName: "fieldKey" });
  const watched = useWatch({ control, name: "workloads" });
  const parsedWatched = workloadsSchema.safeParse({ workloads: watched });
  const resultIsStale = isAnalysisStale(
    engineResult?.workloads.map((item) => item.workload) ?? null,
    parsedWatched.success ? parsedWatched.data.workloads : null,
  );

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = savedDraftSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          const workloads = parsed.data.workloads.map((draft) => ({
            ...draft,
            modelId: draft.providerId && isModelForProvider(draft.modelId, draft.providerId) ? draft.modelId : "",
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

  function importWorkloads(drafts: ReviewDraft[], mode: "append" | "replace") {
    if (!drafts.length) return false;
    if (mode === "replace" && !window.confirm("Replace all existing calculator workloads with the reviewed workloads?")) return false;
    const existing = getValues("workloads");
    const combined = prepareImport(existing, drafts, mode, newId);
    if (mode === "append") append(combined.slice(existing.length), { shouldFocus: false });
    else replace(combined);
    setEngineError("");
    setImportNotice("Workloads imported. Complete any missing fields, then calculate savings.");
    setInputMode("manual");
    window.requestAnimationFrame(() => document.getElementById("calculator-title")?.focus());
    return true;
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
      <div className="input-mode" role="group" aria-label="Workload entry method">
        <button type="button" className="form-button" aria-pressed={inputMode === "manual"} onClick={() => setInputMode("manual")}>Manual entry</button>
        <button type="button" className="form-button" aria-pressed={inputMode === "ai"} onClick={() => { setImportNotice(""); setInputMode("ai"); }}>Describe with AI</button>
      </div>
      {inputMode === "ai" && <IntakePanel onImport={importWorkloads} onManual={() => setInputMode("manual")} />}
      <p role="status" className="intake-status">{importNotice}</p>
      <div hidden={inputMode !== "manual"}>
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
      </form>
        {engineResult && <div ref={resultsRef}><ResultsSummary result={engineResult} stale={resultIsStale} onEdit={editWorkload} onRecalculate={recalculate} /></div>}
      </div>
    </FormProvider>
  );
}
