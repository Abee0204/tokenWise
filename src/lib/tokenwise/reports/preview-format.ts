export const PREVIEW_WIDTH = 1200;
export const PREVIEW_HEIGHT = 630;
export const PREVIEW_ALT = "TokenWise report preview with estimated annual savings and monthly cost comparison";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD",
  notation: "compact", maximumFractionDigits: 1 });
const scientific = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD",
  notation: "scientific", maximumFractionDigits: 2 });

export function formatPreviewMoney(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "Unavailable";
  if (value > 0 && value < 0.01) return "<$0.01";
  if (value >= 1e15) return scientific.format(value);
  if (value >= 1e6) return compact.format(value);
  return dollars.format(value);
}

export function formatPreviewPercent(value: number): string {
  if (!Number.isFinite(value) || value < 0 || value > 100) return "Unavailable";
  if (value > 0 && value < 0.1) return "<0.1%";
  return `${value.toFixed(1)}%`;
}

export function comparisonWidths(current: number, optimized: number) {
  const max = Math.max(current, optimized);
  if (!Number.isFinite(max) || max <= 0 || current < 0 || optimized < 0) return { current: 0, optimized: 0 };
  return { current: current / max * 100, optimized: optimized / max * 100 };
}
