import type { EngineResult } from "../tokenwise/engine/types";
import type { WorkloadInput } from "../tokenwise/types";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// Domain snapshots are validated and sanitized by the server before persistence.
export type ReportSnapshot = { workloads: WorkloadInput[]; result: EngineResult };

type Table<Row, Required extends keyof Row, Relationships extends unknown[] = []> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type ReportRow = {
  id: string; created_at: string; workload_snapshot: Json; optimization_snapshot: Json;
  creation_key: string | null;
  current_monthly_cost: number; optimized_monthly_cost: number; monthly_savings: number;
  annual_savings: number; pricing_version: string; report_schema_version: number;
};
type LeadRow = {
  id: string; created_at: string; email: string; company: string | null; role: string | null;
  monthly_ai_spend_band: "under-100" | "100-999" | "1000-9999" | "10000-plus" | "undisclosed" | null;
  report_id: string | null; intent: "consultation" | "price-drop" | "save-report" | "other";
  email_delivery_status: "not_requested" | "awaiting_integration" | "pending" | "sending" | "accepted" | "sent" | "failed" | "uncertain";
  resend_message_id: string | null; email_attempted_at: string | null;
  report_snapshot: Json | null;
  publication_consent: boolean;
};
type RateLimitRow = {
  scope: "gemini_intake" | "lead_capture" | "report_creation"; ip_hash: string; window_start: string;
  expires_at: string; request_count: number;
};
type DailyUsageRow = {
  accounting_error: boolean;
  budget_date: string; daily_limit_microusd: number; reserved_microusd: number;
  confirmed_microusd: number; total_requests: number; confirmed_requests: number;
  failed_requests: number; uncertain_requests: number;
};
type ReservationRow = {
  accounting_error: boolean;
  discrepancy_microusd: number | null;
  id: string; budget_date: string; created_at: string; reconciled_at: string | null;
  reserved_microusd: number; actual_microusd: number | null;
  status: "reserved" | "confirmed" | "failed" | "uncertain";
};

export type Database = {
  public: {
    Tables: {
      reports: Table<ReportRow, "workload_snapshot" | "optimization_snapshot" | "current_monthly_cost" |
        "optimized_monthly_cost" | "monthly_savings" | "annual_savings" | "pricing_version" | "report_schema_version">;
      leads: Table<LeadRow, "email" | "intent", [{
        foreignKeyName: "leads_report_id_fkey"; columns: ["report_id"]; isOneToOne: false;
        referencedRelation: "reports"; referencedColumns: ["id"];
      }]>;
      rate_limits: Table<RateLimitRow, "scope" | "ip_hash" | "window_start" | "expires_at">;
      llm_daily_usage: Table<DailyUsageRow, "budget_date">;
      llm_usage_reservations: Table<ReservationRow, "budget_date" | "reserved_microusd", [{
        foreignKeyName: "llm_usage_reservations_budget_date_fkey"; columns: ["budget_date"]; isOneToOne: false;
        referencedRelation: "llm_daily_usage"; referencedColumns: ["budget_date"];
      }]>;
    };
    Views: Record<never, never>;
    Functions: {
      publish_lead_report: {
        Args: { p_lead_id: string; p_workloads: Json; p_snapshot: Json; p_allow_create: boolean };
        Returns: string;
      };
      reserve_llm_budget: {
        Args: { p_max_microusd: number; p_limit_microusd: number };
        Returns: { status: string; reservation_id: string | null; remaining_microusd: number; reset_at: string }[];
      };
      reconcile_llm_budget: {
        Args: { p_reservation_id: string; p_actual_microusd: number | null; p_accounting_error: boolean };
        Returns: { status: string; accounting_error: boolean }[];
      };
      consume_rate_limit: {
        Args: { p_scope: string; p_ip_hash: string };
        Returns: { allowed: boolean; remaining: number; reset_at: string; retry_after_seconds: number }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
