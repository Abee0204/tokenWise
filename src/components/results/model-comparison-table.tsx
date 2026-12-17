import { Fragment } from "react";
import type { AlternativeModel } from "@/lib/tokenwise/engine";
import { formatMoney, formatPrice, providerName } from "./format";

type Props = { alternatives: AlternativeModel[]; selectedModelId: string | null };

export function ModelComparisonTable({ alternatives, selectedModelId }: Props) {
  return (
    <div className="alternative-table-wrap">
      <p className="report-intro-note">Alternative costs use published list prices with this workload’s token mix. They do not include cache or batch adjustments. Quality tiers are screening heuristics, not guarantees of equivalent output.</p>
      {alternatives.length === 0 ? (
        <p className="no-alternatives">No cheaper alternative passed the engine’s quality, context and pricing checks.</p>
      ) : (
        <table className="alternative-table">
          <thead><tr><th scope="col">Provider / model</th><th scope="col">Quality screen</th><th scope="col">Input / 1M</th><th scope="col">Output / 1M</th><th scope="col">List estimate / month</th><th scope="col">Potential list-price savings</th></tr></thead>
          <tbody>
            {alternatives.map((alternative) => {
              const selected = alternative.modelId === selectedModelId;
              return (
                <Fragment key={alternative.modelId}>
                <tr key={alternative.modelId} className={selected ? "alternative-selected" : undefined} aria-current={selected ? "true" : undefined}>
                  <td data-label="Provider / model"><span className="alternative-provider">{providerName(alternative.providerId)}</span><strong>{alternative.modelName}{selected && <em>Selected</em>}</strong></td>
                  <td data-label="Quality screen"><span className={`quality-tier quality-${alternative.qualityTier}`}>{alternative.qualityTier}</span></td>
                  <td data-label="Input / 1M">{formatPrice(alternative.inputPricePerMillion)}</td>
                  <td data-label="Output / 1M">{formatPrice(alternative.outputPricePerMillion)}</td>
                  <td data-label="List estimate / month">{formatMoney(alternative.monthlyCost)}</td>
                  <td data-label="Potential list-price savings">{formatMoney(alternative.potentialMonthlySavings)}</td>
                </tr>
                <tr className="alternative-description" key={`${alternative.modelId}-details`}><td colSpan={6}><span>{alternative.reason}</span> {alternative.tradeOff}</td></tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
