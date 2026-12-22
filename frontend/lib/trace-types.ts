export type TraceStatus = "ok" | "error";

export type TraceNodeType = "execution" | "misconception" | "checkpoint";

export type TraceSeverity = "success" | "warning" | "error" | "info";

export interface TraceNode {
  id: string;
  type: TraceNodeType;
  line: number;
  label: string;
  summary: string;
  severity: TraceSeverity;
  position: { x: number; y: number };
}

export interface TraceEdge {
  id: string;
  source: string;
  target: string;
  animated: boolean;
  label: string;
}

export type GateCheckId = "syntax" | "anchors" | "budget";
export type GateCheckStatus = "pass" | "warn" | "fail";

export interface GateCheck {
  id: GateCheckId;
  label: string;
  status: GateCheckStatus;
  message: string;
}

export interface TraceResponse {
  trace_id: string;
  status: TraceStatus;
  language: "python";
  nodes: TraceNode[];
  edges: TraceEdge[];
  gate_checks: GateCheck[];
}

export interface SampleTracePreset {
  id: string;
  title: string;
  subtitle: string;
  code: string;
  trace: TraceResponse;
}

export interface CustomTraceSession {
  id: string;
  title: string;
  code: string;
  codeHash?: string;
  trace: TraceResponse | null;
  hypotheses: Record<string, string>;
  shareSlug?: string | null;
  isShared?: boolean;
  createdAt: number;
  updatedAt?: number;
}

export type SidebarTab = "workspace" | "misconceptions" | "probes" | "library";

export interface WorkspaceSettings {
  strictRedundancy: boolean;
  editorFontSize: 12 | 14 | 16;
  autoOpenProbeDrawer: boolean;
}

export type EvaluateVerdict = "correct" | "partial" | "incorrect";
export type EvaluateAction = "implement_fix" | "follow_up_question";

export interface EvaluateHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface EvaluateRequest {
  code: string;
  line: number;
  node_title: string;
  question: string;
  user_answer: string;
  trace_context?: string;
  history: EvaluateHistoryTurn[];
  // Optional persistence fields for saved custom sessions
  session_id?: string;
  code_hash?: string;
  node_id?: string;
}

export interface EvaluateResponse {
  verdict: EvaluateVerdict;
  feedback: string;
  action: EvaluateAction;
  follow_up_question: string | null;
  fix_hint: string | null;
  turn_id?: string | null;
  created_at?: string | null;
}

export interface ProbeThreadTurn {
  id: string;
  userAnswer: string;
  evaluation: EvaluateResponse;
  createdAt: number;
}

export type ViewState = "ready" | "loading" | "empty" | "error";

// ── Backend Persistence API Types ─────────────────────────────────────────────

export type DbHealthStatus = "ok" | "unconfigured" | "error";

export interface DbHealthResponse {
  status: DbHealthStatus;
  detail: string;
}

export interface ApiSettingsPayload {
  strict_redundancy: boolean;
  editor_font_size: 12 | 14 | 16;
  auto_open_probe_drawer: boolean;
}

export interface ApiProbeTurn {
  id: string;
  session_id: string;
  code_hash: string;
  node_id: string;
  node_title: string;
  line: number;
  question: string;
  user_answer: string;
  verdict: EvaluateVerdict;
  feedback: string;
  action: EvaluateAction;
  follow_up_question: string | null;
  fix_hint: string | null;
  created_at: string;
}

export interface ApiSessionSummary {
  id: string;
  title: string;
  language: "python";
  code: string;
  code_hash: string;
  trace: TraceResponse | null;
  hypotheses: Record<string, string>;
  share_slug: string | null;
  is_shared: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiSessionDetail extends ApiSessionSummary {
  probe_turns: ApiProbeTurn[];
}

export interface ApiImportProbeTurnItem {
  node_id: string;
  code_hash: string;
  node_title: string;
  line: number;
  question: string;
  user_answer: string;
  verdict: EvaluateVerdict;
  feedback: string;
  action: EvaluateAction;
  follow_up_question: string | null;
  fix_hint: string | null;
  created_at_ms?: number;
}

export interface ApiImportSessionItem {
  client_id?: string;
  title: string;
  code: string;
  code_hash?: string;
  trace: TraceResponse | null;
  hypotheses: Record<string, string>;
  created_at_ms?: number;
  probe_turns: ApiImportProbeTurnItem[];
}

export interface ApiImportSessionsRequest {
  sessions: ApiImportSessionItem[];
  settings?: ApiSettingsPayload;
}

export interface ApiImportSessionsResponse {
  imported_count: number;
  sessions: ApiSessionDetail[];
  settings: ApiSettingsPayload;
}

// ── Pseudocode Translator Types ───────────────────────────────────────────────

export interface PseudocodeStep {
  line: number;
  indent: number;
  text: string;
}

export interface PseudocodeResponse {
  status: "ok" | "error";
  source: "llm" | "ast";
  summary: string;
  steps: PseudocodeStep[];
  plain_text: string;
}
