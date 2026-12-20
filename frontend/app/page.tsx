"use client";

import { useCallback, useEffect, useState } from "react";
import { Menu } from "lucide-react";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { SessionSidebar } from "@/components/layout/session-sidebar";
import { CodeEditorPane } from "@/components/workspace/code-editor-pane";
import { MisconceptionGraphPane } from "@/components/workspace/misconception-graph-pane";
import { DryRunGateModal } from "@/components/workspace/dry-run-gate-modal";
import { SAMPLE_TRACE_PRESETS } from "@/lib/sample-traces";
import { checkBackendHealth, fetchTraceAnalysis } from "@/lib/trace-api";
import type {
  CustomTraceSession,
  TraceNode,
  TraceResponse,
  ViewState,
} from "@/lib/trace-types";
import { cn } from "@/lib/utils";

const VIEW_STATES: ViewState[] = ["ready", "loading", "empty", "error"];
const CUSTOM_SESSIONS_STORAGE_KEY = "socratic-trace:custom-sessions:v1";

function emptyTrace(traceId: string): TraceResponse {
  return {
    trace_id: traceId,
    status: "ok",
    language: "python",
    nodes: [],
    edges: [],
    gate_checks: [],
  };
}

export default function WorkspacePage() {
  const [customSessions, setCustomSessions] = useState<CustomTraceSession[]>(
    [],
  );
  const [sessionsHydrated, setSessionsHydrated] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState(
    SAMPLE_TRACE_PRESETS[0].id,
  );

  const activeCustomSession =
    customSessions.find((s) => s.id === activeSessionId) ?? null;
  const activePreset =
    SAMPLE_TRACE_PRESETS.find((p) => p.id === activeSessionId) ??
    SAMPLE_TRACE_PRESETS[0];
  const activeTitle = activeCustomSession?.title ?? activePreset.title;

  const [code, setCode] = useState(SAMPLE_TRACE_PRESETS[0].code);
  const [liveTrace, setLiveTrace] = useState<TraceResponse>(
    SAMPLE_TRACE_PRESETS[0].trace,
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    SAMPLE_TRACE_PRESETS[0].trace.nodes[2]?.id ?? null,
  );
  const [selectedLine, setSelectedLine] = useState<number | null>(
    SAMPLE_TRACE_PRESETS[0].trace.nodes[2]?.line ?? null,
  );
  const [jumpNonce, setJumpNonce] = useState(0);
  const [mobileTab, setMobileTab] = useState<"code" | "graph">("code");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dryRunOpen, setDryRunOpen] = useState(false);

  const [viewState, setViewState] = useState<ViewState>("ready");
  const [backendStatus, setBackendStatus] = useState<
    "checking" | "connected" | "offline"
  >("checking");
  const [apiError, setApiError] = useState<string | null>(null);
  const [editorErrorDismissed, setEditorErrorDismissed] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOM_SESSIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomTraceSession[];
        if (Array.isArray(parsed)) {
          setCustomSessions(parsed);
        }
      }
    } catch {
      // ignore localStorage read errors
    } finally {
      setSessionsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!sessionsHydrated) return;
    try {
      window.localStorage.setItem(
        CUSTOM_SESSIONS_STORAGE_KEY,
        JSON.stringify(customSessions),
      );
    } catch {
      // ignore localStorage write errors
    }
  }, [customSessions, sessionsHydrated]);

  useEffect(() => {
    let active = true;
    void checkBackendHealth().then((ok) => {
      if (active) setBackendStatus(ok ? "connected" : "offline");
    });
    return () => {
      active = false;
    };
  }, []);

  // Responsive split orientation: horizontal on >=1024px, vertical on narrower screens
  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const runLiveTrace = useCallback(
    async ({ openModal = false }: { openModal?: boolean } = {}) => {
      if (code.trim().length === 0) {
        setViewState("empty");
        setApiError(null);
        if (openModal) setDryRunOpen(true);
        return;
      }

      if (openModal) setDryRunOpen(true);
      setViewState("loading");
      setApiError(null);
      setEditorErrorDismissed(false);

      try {
        const result = await fetchTraceAnalysis(code);
        setBackendStatus("connected");
        setLiveTrace(result);
        if (activeCustomSession) {
          setCustomSessions((prev) =>
            prev.map((s) =>
              s.id === activeCustomSession.id
                ? { ...s, code, trace: result }
                : s,
            ),
          );
        }
        const focusNode =
          result.nodes.find((n) => n.severity === "error") ??
          result.nodes.find((n) => n.severity === "warning") ??
          result.nodes[0];
        setSelectedNodeId(focusNode?.id ?? null);
        setSelectedLine(focusNode?.line ?? null);
        setViewState("ready");
      } catch (err) {
        setBackendStatus("offline");
        const message =
          err instanceof Error
            ? err.message
            : "Failed to reach SocraticTrace backend.";
        setApiError(message);
        setViewState("error");
      }
    },
    [code, activeCustomSession],
  );

  const handleSelectPreset = useCallback(async (id: string) => {
    const preset = SAMPLE_TRACE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveSessionId(id);
    setCode(preset.code);
    // Clear stale markers/nodes first, then auto-trace if backend is live
    setSelectedNodeId(null);
    setSelectedLine(null);
    setLiveTrace({
      trace_id: preset.trace.trace_id,
      status: "ok",
      language: "python",
      nodes: [],
      edges: [],
      gate_checks: preset.trace.gate_checks,
    });
    setApiError(null);
    setViewState("ready");
    setEditorErrorDismissed(false);

    try {
      const liveResult = await fetchTraceAnalysis(preset.code);
      setBackendStatus("connected");
      setLiveTrace(liveResult);
      const focusNode =
        liveResult.nodes.find((n) => n.severity === "error") ??
        liveResult.nodes.find((n) => n.severity === "warning") ??
        liveResult.nodes[0];
      setSelectedNodeId(focusNode?.id ?? null);
      setSelectedLine(focusNode?.line ?? null);
    } catch {
      setBackendStatus("offline");
      // Backend offline: fall back to preset's built-in trace
      setLiveTrace(preset.trace);
      const fallbackNode =
        preset.trace.nodes.find((n) => n.severity === "error") ??
        preset.trace.nodes.find((n) => n.severity === "warning") ??
        preset.trace.nodes[0];
      setSelectedNodeId(fallbackNode?.id ?? null);
      setSelectedLine(fallbackNode?.line ?? null);
    }
  }, []);

  const handleNewTrace = useCallback(() => {
    const maxNum = customSessions.reduce((max, s) => {
      const m = /^New Trace (\d+)$/.exec(s.title);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const nextNum = maxNum + 1;
    const id = `custom_${Date.now()}_${nextNum}`;
    const newSession: CustomTraceSession = {
      id,
      title: `New Trace ${nextNum}`,
      code: "",
      trace: null,
      hypotheses: {},
      createdAt: Date.now(),
    };
    setCustomSessions((prev) => [...prev, newSession]);
    setActiveSessionId(id);
    setCode("");
    setLiveTrace(emptyTrace(id));
    setSelectedNodeId(null);
    setSelectedLine(null);
    setApiError(null);
    setEditorErrorDismissed(false);
    setViewState("ready");
    if (!isDesktop) setMobileTab("code");
  }, [customSessions, isDesktop]);

  const handleSelectCustomSession = useCallback(
    (id: string) => {
      const session = customSessions.find((s) => s.id === id);
      if (!session) return;
      setActiveSessionId(id);
      setCode(session.code);
      const restoredTrace = session.trace ?? emptyTrace(id);
      setLiveTrace(restoredTrace);
      const focusNode =
        restoredTrace.nodes.find((n) => n.severity === "error") ??
        restoredTrace.nodes.find((n) => n.severity === "warning") ??
        restoredTrace.nodes[0];
      setSelectedNodeId(focusNode?.id ?? null);
      setSelectedLine(focusNode?.line ?? null);
      setApiError(null);
      setEditorErrorDismissed(false);
      setViewState("ready");
    },
    [customSessions],
  );

  const handleDeleteCustomSession = useCallback(
    (id: string) => {
      const remaining = customSessions.filter((s) => s.id !== id);
      setCustomSessions(remaining);
      if (activeSessionId === id) {
        if (remaining.length > 0) {
          const fallback = remaining[remaining.length - 1];
          setActiveSessionId(fallback.id);
          setCode(fallback.code);
          setLiveTrace(fallback.trace ?? emptyTrace(fallback.id));
          setSelectedNodeId(null);
          setSelectedLine(null);
        } else {
          void handleSelectPreset(SAMPLE_TRACE_PRESETS[0].id);
        }
      }
    },
    [customSessions, activeSessionId, handleSelectPreset],
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setCode(nextCode);
      if (activeCustomSession) {
        setCustomSessions((prev) =>
          prev.map((s) =>
            s.id === activeCustomSession.id ? { ...s, code: nextCode } : s,
          ),
        );
      }
    },
    [activeCustomSession],
  );

  const handleSubmitHypothesis = useCallback(
    (probeKey: string, thought: string) => {
      if (!activeCustomSession) return;
      setCustomSessions((prev) =>
        prev.map((s) =>
          s.id === activeCustomSession.id
            ? { ...s, hypotheses: { ...s.hypotheses, [probeKey]: thought } }
            : s,
        ),
      );
    },
    [activeCustomSession],
  );

  const handleSelectNode = (node: TraceNode | null) => {
    setSelectedNodeId(node?.id ?? null);
    setSelectedLine(node?.line ?? null);
  };

  const handleLoadSample = () => {
    void handleSelectPreset(SAMPLE_TRACE_PRESETS[0].id);
  };

  const handleClearCode = () => {
    handleCodeChange("");
    setSelectedNodeId(null);
    setSelectedLine(null);
    setApiError(null);
  };

  const handleConfirmDryRun = () => {
    setDryRunOpen(false);
  };

  const effectiveEditorState: ViewState =
    viewState === "error" && editorErrorDismissed ? "ready" : viewState;

  const syntaxErrorNode =
    liveTrace.status === "error"
      ? liveTrace.nodes.find((n) => n.severity === "error")
      : undefined;

  const editorBannerMessage =
    effectiveEditorState === "error"
      ? (apiError ?? "IndentationError: unexpected indent on line 5")
      : !editorErrorDismissed && syntaxErrorNode
        ? `${syntaxErrorNode.label}: ${syntaxErrorNode.summary}`
        : null;

  const editorBannerLine =
    effectiveEditorState === "error"
      ? 5
      : (syntaxErrorNode?.line ?? null);

  return (
    <div className="flex min-h-screen lg:h-screen w-full max-w-full flex-col overflow-x-hidden overflow-y-auto lg:overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      {/* Compact Workspace Top Utility Strip (36px) */}
      <div className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[#111114] px-3 py-1 sm:px-4 sm:py-0 text-xs">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open traces menu"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--line2)] bg-[#09090B] text-[var(--muted)] hover:text-[#FAFAFA] md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#FF6A3D] shadow-[0_0_8px_#FF6A3D]" />
          <span className="truncate font-medium text-[#FAFAFA]">
            {activeTitle}
          </span>
          <span className="hidden md:inline text-[var(--subtle)]">·</span>
          <span className="hidden md:inline truncate font-mono text-[11px] text-[var(--muted)]">
            {liveTrace.trace_id}
          </span>
          <span
            title={
              backendStatus === "connected"
                ? "FastAPI backend connected"
                : backendStatus === "offline"
                  ? "FastAPI backend offline (using local preset)"
                  : "Checking backend..."
            }
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[#09090B] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]"
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                backendStatus === "connected"
                  ? "bg-[#22C55E]"
                  : backendStatus === "offline"
                    ? "bg-[#F59E0B]"
                    : "bg-[#52525B] animate-pulse",
              )}
            />
            {backendStatus === "connected"
              ? "Connected"
              : backendStatus === "offline"
                ? "Offline"
                : "Checking"}
          </span>
        </div>

        {/* UI State Switcher for Ready / Loading / Empty / Error */}
        <div className="hidden md:flex items-center gap-1.5">
          <span className="hidden md:inline text-[11px] text-[var(--subtle)]">
            State:
          </span>
          <div className="flex items-center rounded-md border border-[var(--line2)] bg-[#09090B] p-0.5">
            {VIEW_STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setViewState(s);
                  setEditorErrorDismissed(false);
                  if (s !== "error") setApiError(null);
                }}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] font-medium capitalize transition-colors",
                  viewState === s
                    ? "bg-[#FF6A3D]/20 text-[#FF6A3D]"
                    : "text-[var(--muted)] hover:text-[#FAFAFA]",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile & Tablet (< 1024px) Segmented Tab Switcher */}
      {!isDesktop && (
        <div className="flex shrink-0 items-center border-b border-[var(--line)] bg-[#111114] px-3 py-1.5 lg:hidden">
          <div
            role="tablist"
            aria-label="Workspace view"
            className="grid w-full grid-cols-2 rounded-lg border border-[var(--line2)] bg-[#09090B] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === "code"}
              onClick={() => setMobileTab("code")}
              className={cn(
                "min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors",
                mobileTab === "code"
                  ? "bg-[#111114] text-[#FF6A3D] border border-[#FF6A3D]/35"
                  : "text-[var(--muted)] hover:text-[#FAFAFA] border border-transparent",
              )}
            >
              Code
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === "graph"}
              onClick={() => setMobileTab("graph")}
              className={cn(
                "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium tabular-nums transition-colors",
                mobileTab === "graph"
                  ? "bg-[#111114] text-[#FF6A3D] border border-[#FF6A3D]/35"
                  : "text-[var(--muted)] hover:text-[#FAFAFA] border border-transparent",
              )}
            >
              <span>Graph</span>
              <span className="rounded-full bg-[#FAFAFA]/10 px-1.5 py-0.5 text-[10px] text-[#FAFAFA]">
                {liveTrace.nodes.length}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 3-Pane Split Workspace (Desktop) / Scrollable Stacked Workspace (Mobile & Tablet) */}
      <div className="flex flex-1 flex-col md:flex-row lg:min-h-0 w-full lg:overflow-hidden">
        <SessionSidebar
          presets={SAMPLE_TRACE_PRESETS}
          customSessions={customSessions}
          activeSessionId={activeSessionId}
          historyState={viewState === "error" && apiError ? "ready" : viewState}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onSelectPreset={(id) => void handleSelectPreset(id)}
          onSelectCustomSession={handleSelectCustomSession}
          onDeleteCustomSession={handleDeleteCustomSession}
          onNewTrace={handleNewTrace}
          onRetryHistory={() => setViewState("ready")}
        />

        <main className="flex-1 min-w-0 lg:min-h-0">
          {isDesktop ? (
            <ResizablePanelGroup orientation="horizontal">
              <ResizablePanel defaultSize={48} minSize={28} border="right">
                <CodeEditorPane
                  code={viewState === "empty" ? "" : code}
                  onChangeCode={handleCodeChange}
                  selectedLine={selectedLine}
                  jumpNonce={jumpNonce}
                  traceNodes={liveTrace.nodes}
                  presets={SAMPLE_TRACE_PRESETS}
                  activePresetId={activeSessionId}
                  onSelectPreset={(id) => void handleSelectPreset(id)}
                  editorState={effectiveEditorState}
                  errorMessage={editorBannerMessage}
                  errorLine={editorBannerLine}
                  onDismissError={() => setEditorErrorDismissed(true)}
                  onLoadSample={handleLoadSample}
                  onClearCode={handleClearCode}
                  onRunAnalysis={() => void runLiveTrace({ openModal: false })}
                />
              </ResizablePanel>

              <ResizableHandle orientation="horizontal" />

              <ResizablePanel defaultSize={52} minSize={28}>
                <MisconceptionGraphPane
                  trace={liveTrace}
                  graphState={viewState}
                  errorMessage={apiError}
                  selectedNodeId={selectedNodeId}
                  fitTrigger="desktop"
                  submittedHypotheses={activeCustomSession?.hypotheses}
                  onSubmitHypothesis={handleSubmitHypothesis}
                  onSelectNode={handleSelectNode}
                  onJumpToLine={(line) => {
                    setSelectedLine(line);
                    setJumpNonce((n) => n + 1);
                  }}
                  onOpenDryRunGate={() => void runLiveTrace({ openModal: true })}
                  onRetryAnalysis={() => void runLiveTrace({ openModal: false })}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="flex flex-col w-full">
              <div
                id="mobile-code-section"
                className={cn(
                  "h-[52vh] min-h-[340px] w-full border-b border-[var(--line2)]",
                  mobileTab === "graph" && "hidden",
                )}
              >
                <CodeEditorPane
                  code={viewState === "empty" ? "" : code}
                  onChangeCode={handleCodeChange}
                  selectedLine={selectedLine}
                  jumpNonce={jumpNonce}
                  traceNodes={liveTrace.nodes}
                  presets={SAMPLE_TRACE_PRESETS}
                  activePresetId={activeSessionId}
                  onSelectPreset={(id) => void handleSelectPreset(id)}
                  editorState={effectiveEditorState}
                  errorMessage={editorBannerMessage}
                  errorLine={editorBannerLine}
                  onDismissError={() => setEditorErrorDismissed(true)}
                  onLoadSample={handleLoadSample}
                  onClearCode={handleClearCode}
                  onRunAnalysis={() => {
                    void runLiveTrace({ openModal: false });
                    setMobileTab("graph");
                  }}
                />
              </div>
              <div
                id="mobile-graph-section"
                className={cn(
                  "w-full",
                  mobileTab === "code" && "hidden",
                )}
              >
                <MisconceptionGraphPane
                  trace={liveTrace}
                  graphState={viewState}
                  errorMessage={apiError}
                  selectedNodeId={selectedNodeId}
                  fitTrigger={mobileTab}
                  submittedHypotheses={activeCustomSession?.hypotheses}
                  onSubmitHypothesis={handleSubmitHypothesis}
                  onSelectNode={handleSelectNode}
                  onJumpToLine={(line) => {
                    setMobileTab("code");
                    setSelectedLine(line);
                    setJumpNonce((n) => n + 1);
                  }}
                  onOpenDryRunGate={() => void runLiveTrace({ openModal: true })}
                  onRetryAnalysis={() => void runLiveTrace({ openModal: false })}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Dry-Run Gate Modal */}
      <DryRunGateModal
        open={dryRunOpen}
        onClose={() => setDryRunOpen(false)}
        traceId={liveTrace.trace_id}
        checks={liveTrace.gate_checks}
        gateState={viewState}
        errorMessage={apiError}
        onRetry={() => void runLiveTrace({ openModal: true })}
        onConfirmExecute={handleConfirmDryRun}
      />
    </div>
  );
}
