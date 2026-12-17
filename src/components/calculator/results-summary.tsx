import type { EngineResult } from "@/lib/tokenwise/engine";
import { ResultsDashboard } from "@/components/results/results-dashboard";

type Props = {
  result: EngineResult;
  stale: boolean;
  onEdit: () => void;
  onRecalculate: () => void;
};

export function ResultsSummary(props: Props) {
  return <ResultsDashboard {...props} />;
}





