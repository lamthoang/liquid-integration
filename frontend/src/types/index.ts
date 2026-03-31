export interface TargetColumn {
  name: string;
  type: string;
  description?: string;
}

export interface TargetTable {
  name: string;
  description?: string;
  columns: TargetColumn[];
}

export interface TargetSchema {
  name: string;
  description?: string;
  tables: TargetTable[];
}

export interface SchemaTemplate {
  id: string;
  name: string;
  description: string;
  table_count: number;
}

export interface CatalogInfo {
  name: string;
  catalog_type?: string;
  comment?: string;
  owner?: string;
}

export interface SchemaInfo {
  name: string;
  full_name?: string;
  comment?: string;
}

export interface ColumnMapping {
  target_table: string;
  target_column: string;
  status: "mapped" | "derivable" | "missing";
  source_tables?: string[];
  source_columns?: string[];
  transformation?: string;
  confidence?: number;
  notes?: string;
}

export interface TableReport {
  target_table: string;
  columns: ColumnMapping[];
  mapped_count: number;
  derivable_count: number;
  missing_count: number;
  coverage_pct: number;
  source_tables_needed: string[];
  transformations_needed: { column: string; transformation: string }[];
}

export interface ReportRisk {
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  mitigation?: string;
  affected_tables?: string[];
}

export interface ReportAssumption {
  assumption: string;
  rationale: string;
  impact_if_wrong: string;
  affected_tables?: string[];
}

export interface GapReport {
  summary: {
    target_tables: number;
    total_columns: number;
    mapped_columns: number;
    derivable_columns: number;
    missing_columns: number;
    overall_coverage_pct: number;
    source_tables_used: number;
  };
  tables: TableReport[];
  data_quality_notes: { table: string; issue: string; severity: string }[];
  risks: ReportRisk[];
  assumptions: ReportAssumption[];
}

export interface Pipeline {
  type: string;
  target_table: string;
  code: string;
  language: string;
}

export type DeployStageId =
  | "queued"
  | "preparing_sql"
  | "uploading"
  | "creating_pipeline"
  | "submitting"
  | "waiting_for_compute"
  | "executing"
  | "verifying"
  | "done";

export interface DeploymentRecord {
  id: string;
  target_table: string;
  pipeline_type: string;
  status: "pending" | "running" | "success" | "failed";
  stage?: DeployStageId;
  stage_label?: string;
  stages_completed?: DeployStageId[];
  started_at: number;
  finished_at: number;
  duration_ms: number | null;
  error?: string;
  row_count?: number;
  statement_id?: string;
}

export const DEPLOY_STAGES_SQL: { id: DeployStageId; label: string }[] = [
  { id: "preparing_sql", label: "Preparing SQL" },
  { id: "submitting", label: "Submitting to warehouse" },
  { id: "waiting_for_compute", label: "Waiting for compute" },
  { id: "executing", label: "Executing query" },
  { id: "verifying", label: "Verifying results" },
  { id: "done", label: "Complete" },
];

export const DEPLOY_STAGES_SDP: { id: DeployStageId; label: string }[] = [
  { id: "preparing_sql", label: "Preparing SQL" },
  { id: "uploading", label: "Uploading to workspace" },
  { id: "creating_pipeline", label: "Creating pipeline" },
  { id: "submitting", label: "Starting pipeline update" },
  { id: "waiting_for_compute", label: "Waiting for compute" },
  { id: "executing", label: "Executing pipeline" },
  { id: "verifying", label: "Verifying results" },
  { id: "done", label: "Complete" },
];

export interface ValidationResult {
  target_table: string;
  valid: boolean;
  sql: string;
  error?: string;
  plan?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: Record<string, unknown>;
  timestamp: number;
}

export interface ExplorationStep {
  id: string;
  label: string;
  toolName: string;
  args: Record<string, unknown>;
  status: "running" | "complete" | "error";
  result?: Record<string, unknown>;
  timestamp: number;
  durationMs?: number;
}

export interface ExplorationPlanPhase {
  name: string;
  step_count: number;
  steps: string[];
}

export interface ExplorationPlan {
  total_steps: number;
  phases: ExplorationPlanPhase[];
}

export interface StreamEvent {
  type: "message" | "tool_call" | "tool_result" | "report" | "pipelines" | "plan" | "done";
  content?: string;
  name?: string;
  arguments?: Record<string, unknown>;
  result?: Record<string, unknown>;
  data?: GapReport | { pipelines: Pipeline[] } | ExplorationPlan;
}
