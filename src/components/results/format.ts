import { getModel, getProvider } from "@/lib/tokenwise/model-catalog";
import type { OptimizationMethod, WorkloadResult } from "@/lib/tokenwise/engine";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatMoney(value: number): string {
  return Number.isFinite(value) && value >= 0 ? currency.format(value) : "Unavailable";
}

export function formatSignedMoney(value: number): string {
  if (!Number.isFinite(value)) return "Unavailable";
  if (value < 0) return `−${currency.format(Math.abs(value))}`;
  return currency.format(value);
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "Unavailable";
  return `${value.toFixed(digits)}%`;
}

export function formatCount(value: number): string {
  return Number.isFinite(value) && value >= 0 ? integer.format(value) : "Unavailable";
}

export function formatPrice(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? `$${decimal.format(value)}`
    : "Not listed";
}

export function providerName(providerId: WorkloadResult["currentModel"]["providerId"]): string {
  return getProvider(providerId).name;
}

export function modelName(modelId: string | undefined, fallback: string): string {
  if (!modelId) return fallback;
  return getModel(modelId)?.displayName ?? fallback;
}

export const METHOD_LABELS: Record<OptimizationMethod, string> = {
  "model-downgrade": "Model selection",
  "model-routing": "Intelligent routing",
  "prompt-caching": "Prompt caching",
  "batch-processing": "Batch processing",
  "committed-capacity": "Committed capacity scenario",
};

export const STRATEGY_LABELS: Record<WorkloadResult["strategy"], string> = {
  "keep-current": "Keep current model",
  "full-downgrade": "Full model replacement",
  "partial-routing": "Partial model routing",
};
