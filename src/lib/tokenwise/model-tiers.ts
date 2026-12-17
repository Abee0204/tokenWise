import { MODEL_CATALOG } from "./model-catalog";
import type { AIModel, TaskType } from "./types";
import type { TaskQualityTier } from "./engine/types";

const TASKS: readonly TaskType[] = ["Chat", "Classification / Extraction", "Summarisation", "Code generation", "RAG / Q&A", "Agentic / Multi-step"];

function classify(model: AIModel, task: TaskType): TaskQualityTier {
  if (model.aliasOf) {
    const canonical = MODEL_CATALOG.find((entry) => entry.id === model.aliasOf);
    return canonical ? classify(canonical, task) : "unrated";
  }
  if (model.id === "together-ai:deepseek-v4-1-flash-1214") return "unrated";
  if (model.qualityTier === "flagship") return "frontier";
  const routineTask = task === "Chat" || task === "Classification / Extraction" || task === "Summarisation";
  if (model.qualityTier === "mid-tier") return routineTask ? "capable" : "unrated";
  if (routineTask) return "economical";
  return "unrated";
}

export const MODEL_TASK_QUALITY = Object.fromEntries(
  MODEL_CATALOG.map((model) => [model.id, Object.fromEntries(TASKS.map((task) => [task, classify(model, task)]))]),
) as Readonly<Record<string, Readonly<Record<TaskType, TaskQualityTier>>>>;

export function qualityTierForTask(model: AIModel, task: TaskType): TaskQualityTier {
  return MODEL_TASK_QUALITY[model.id]?.[task] ?? classify(model, task);
}


