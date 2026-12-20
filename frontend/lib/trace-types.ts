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
  trace: TraceResponse | null;
  hypotheses: Record<string, string>;
  createdAt: number;
}

export type SidebarTab = "workspace" | "misconceptions" | "probes" | "library";

export interface WorkspaceSettings {
  strictRedundancy: boolean;
  editorFontSize: 12 | 14 | 16;
  autoOpenProbeDrawer: boolean;
}

export type ViewState = "ready" | "loading" | "empty" | "error";
