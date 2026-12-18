"use client";

import { Copy, Trash2 } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import { getModelsForProvider } from "@/lib/tokenwise/model-catalog";
import { AI_PROVIDERS } from "@/lib/tokenwise/model-catalog";
import { QUALITY_REQUIREMENTS, TASK_TYPES } from "@/lib/tokenwise/types";
import type { WorkloadFormValues } from "@/lib/tokenwise/workload-schema";
import { FormHelp } from "./form-help";

type Props = { index: number; count: number; onRemove: () => void; onDuplicate: () => void };
const fieldClass = "field-control";

export function WorkloadCard({ index, count, onRemove, onDuplicate }: Props) {
  const { register, control, setValue, formState: { errors } } = useFormContext<WorkloadFormValues>();
  const providerId = useWatch({ control, name: `workloads.${index}.providerId` });
  const models = providerId ? getModelsForProvider(providerId) : [];
  const itemErrors = errors.workloads?.[index];
  const error = (message?: string) => message ? <span className="field-error" role="alert">{message}</span> : null;

  return (
    <section className="workload-card" aria-labelledby={`workload-title-${index}`}>
      <div className="workload-card-head">
        <div>
          <p className="eyebrow"><span className="eyebrow-rule" /> WORKLOAD {String(index + 1).padStart(2, "0")}</p>
          <h2 id={`workload-title-${index}`}>Current usage profile</h2>
        </div>
        <div className="workload-actions">
          <button type="button" onClick={onDuplicate} className="form-button"><Copy size={14} aria-hidden="true" />Duplicate</button>
          <button type="button" onClick={onRemove} disabled={count <= 1} aria-label={`Remove workload ${index + 1}`} className="form-button form-button-danger"><Trash2 size={14} aria-hidden="true" /><span>Remove</span></button>
        </div>
      </div>
      <div className="workload-grid">
        <label className="form-field"><span className="form-field-top">Current provider</span>
          <select className={fieldClass} {...register(`workloads.${index}.providerId`, { onChange: () => setValue(`workloads.${index}.modelId`, "", { shouldValidate: true }) })}>
            <option value="">Choose a provider</option>
            {AI_PROVIDERS.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
          </select>{error(itemErrors?.providerId?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Current model</span>
          <select className={fieldClass} {...register(`workloads.${index}.modelId`)}><option value="">Choose a model</option>{models.map((model) => <option key={model.id} value={model.id}>{model.displayName}</option>)}</select>{error(itemErrors?.modelId?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Task type</span>
          <select className={fieldClass} {...register(`workloads.${index}.taskType`)}><option value="">Choose a task type</option>{TASK_TYPES.map((task) => <option key={task}>{task}</option>)}</select>{error(itemErrors?.taskType?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Quality requirement</span>
          <select className={fieldClass} {...register(`workloads.${index}.qualityRequirement`)}><option value="">Choose a quality requirement</option>{QUALITY_REQUIREMENTS.map((quality) => <option key={quality}>{quality}</option>)}</select>{error(itemErrors?.qualityRequirement?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Monthly requests</span>
          <input className={fieldClass} type="number" min="1" step="1" inputMode="numeric" placeholder="e.g. 50000" aria-describedby={`requests-help-${index}`} {...register(`workloads.${index}.monthlyRequests`)} />
          <span id={`requests-help-${index}`} className="field-help">Total requests in a typical month.</span>{error(itemErrors?.monthlyRequests?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Average input tokens <FormHelp text="Tokens are the small text units a model reads. Estimate the average prompt length for one request." /></span>
          <input className={fieldClass} type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 1200" {...register(`workloads.${index}.averageInputTokens`)} />{error(itemErrors?.averageInputTokens?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Average output tokens <FormHelp text="Estimate how many tokens the model returns in one response. The current form requires input or output tokens above zero." /></span>
          <input className={fieldClass} type="number" min="0" step="1" inputMode="numeric" placeholder="e.g. 350" {...register(`workloads.${index}.averageOutputTokens`)} />{error(itemErrors?.averageOutputTokens?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Repeated prompt prefix (%) <FormHelp text="The share of input tokens that repeat across requests, such as a fixed system prompt. Prompt caching may reduce this portion when supported." /></span>
          <input className={fieldClass} type="number" min="0" max="100" step="1" inputMode="decimal" placeholder="0" {...register(`workloads.${index}.repeatedPrefixPercent`)} />{error(itemErrors?.repeatedPrefixPercent?.message)}
        </label>
        <label className="form-field"><span className="form-field-top">Can wait up to 24 hours (%) <FormHelp text="The share of requests that can run asynchronously. Some providers offer lower batch rates, with availability and eligibility varying by model." /></span>
          <input className={fieldClass} type="number" min="0" max="100" step="1" inputMode="decimal" placeholder="0" {...register(`workloads.${index}.batchEligiblePercent`)} />{error(itemErrors?.batchEligiblePercent?.message)}
        </label>
      </div>
    </section>
  );
}
