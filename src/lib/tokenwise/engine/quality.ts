import type { AIModel, QualityRequirement, TaskType } from "../types";
import { qualityTierForTask } from "../model-tiers";
import type { TaskQualityTier } from "./types";
const ORDER: Record<TaskQualityTier, number> = { frontier: 0, capable: 1, economical: 2, unrated: 99 };
export function taskQualityTier(model: AIModel, task: TaskType): TaskQualityTier {
  return qualityTierForTask(model, task);
}
export function meetsQualityRequirement(tier: TaskQualityTier, requirement: QualityRequirement): boolean {
  const minimum: Record<QualityRequirement, number> = { "Must stay frontier": 0, "Good enough is fine": 1, "Cheapest that works": 2 };
  return ORDER[tier] <= minimum[requirement];
}
export function qualityTradeOff(tier: TaskQualityTier): string {
  if (tier === "unrated") return "No task-specific quality evidence is recorded; excluded from recommendations.";
  if (tier === "economical") return "Lower-cost tier; verify task quality with representative prompts before rollout.";
  if (tier === "capable") return "Capable tier by catalog family and task fit; outputs can differ from frontier models.";
  return "Frontier tier by current catalog and independent aggregate evidence; this is not a task-level quality guarantee.";
}


