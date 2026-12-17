"use client";

import { Copy, Trash2 } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import { getModelsForProvider } from "@/lib/tokenwise/model-catalog";
import { AI_PROVIDERS } from "@/lib/tokenwise/model-catalog";
import { QUALITY_REQUIREMENTS, TASK_TYPES, type AIProviderId } from "@/lib/tokenwise/types";
import type { WorkloadFormValues } from "@/lib/tokenwise/workload-schema";
import { FormHelp } from "./form-help";

type Props = { index: number; count: number; onRemove: () => void; onDuplicate: () => void };
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

export function WorkloadCard({ index, count, onRemove, onDuplicate }: Props) {
  const { register, control, setValue, formState: { errors } } = useFormContext<WorkloadFormValues>();
  const providerId = useWatch({ control, name: `workloads.${index}.providerId` }) as AIProviderId;
  const models = getModelsForProvider(providerId);
  const itemErrors = errors.workloads?.[index];
  const labelClass = "text-sm font-medium text-slate-800";
  const error = (message?: string) => message ? <span className="mt-1 block text-xs text-rose-700" role="alert">{message}</span> : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby={`workload-title-${index}`}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">Workload {String(index + 1).padStart(2, "0")}</p><h2 id={`workload-title-${index}`} className="mt-1 text-lg font-semibold text-slate-900">Current usage profile</h2></div>
        <div className="flex gap-2">
          <button type="button" onClick={onDuplicate} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700"><Copy size={15} aria-hidden="true" />Duplicate</button>
          <button type="button" onClick={onRemove} disabled={count <= 1} aria-label={`Remove workload ${index + 1}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15} aria-hidden="true" /><span className="hidden sm:inline">Remove</span></button>
        </div>
      </div>
      <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>Current provider
          <select className={fieldClass} {...register(`workloads.${index}.providerId`, { onChange: (event) => setValue(`workloads.${index}.modelId`, getModelsForProvider(event.target.value as AIProviderId)[0]?.id ?? "", { shouldValidate: true }) })}>
            {AI_PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>{error(itemErrors?.providerId?.message)}
        </label>
        <label className={labelClass}>Current model
          <select className={fieldClass} {...register(`workloads.${index}.modelId`)}>{models.map((model) => <option key={model.id} value={model.id}>{model.displayName}</option>)}</select>{error(itemErrors?.modelId?.message)}
        </label>
        <label className={labelClass}>Task type
          <select className={fieldClass} {...register(`workloads.${index}.taskType`)}>{TASK_TYPES.map((task) => <option key={task}>{task}</option>)}</select>{error(itemErrors?.taskType?.message)}
        </label>
        <label className={labelClass}>Quality requirement
          <select className={fieldClass} {...register(`workloads.${index}.qualityRequirement`)}>{QUALITY_REQUIREMENTS.map((quality) => <option key={quality}>{quality}</option>)}</select>{error(itemErrors?.qualityRequirement?.message)}
        </label>
        <label className={labelClass}>Monthly requests
          <input className={fieldClass} type="number" min="1" step="1" inputMode="numeric" placeholder="e.g. 50000" aria-describedby={`requests-help-${index}`} {...register(`workloads.${index}.monthlyRequests`)} />
          <span id={`requests-help-${index}`} className="mt-1 block text-xs font-normal text-slate-500">Total requests in a typical month.</span>{error(itemErrors?.monthlyRequests?.message)}
        </label>
        <label className={labelClass}>Average input tokens <FormHelp text="Tokens are the small text units a model reads. Estimate the average prompt length for one request." />
          <input className={fieldClass} type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 1200" {...register(`workloads.${index}.averageInputTokens`)} />{error(itemErrors?.averageInputTokens?.message)}
        </label>
        <label className={labelClass}>Average output tokens <FormHelp text="Estimate how many tokens the model returns in one response. The current form requires input or output tokens above zero." />
          <input className={fieldClass} type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 350" {...register(`workloads.${index}.averageOutputTokens`)} />{error(itemErrors?.averageOutputTokens?.message)}
        </label>
        <label className={labelClass}>Repeated prompt prefix (%) <FormHelp text="The share of input tokens that repeat across requests, such as a fixed system prompt. Prompt caching may reduce this portion when supported." />
          <input className={fieldClass} type="number" min="0" max="100" step="1" inputMode="decimal" placeholder="0" {...register(`workloads.${index}.repeatedPrefixPercent`)} />{error(itemErrors?.repeatedPrefixPercent?.message)}
        </label>
        <label className={labelClass}>Can wait up to 24 hours (%) <FormHelp text="The share of requests that can run asynchronously. Some providers offer lower batch rates, with availability and eligibility varying by model." />
          <input className={fieldClass} type="number" min="0" max="100" step="1" inputMode="decimal" placeholder="0" {...register(`workloads.${index}.batchEligiblePercent`)} />{error(itemErrors?.batchEligiblePercent?.message)}
        </label>
      </div>
    </section>
  );
}
