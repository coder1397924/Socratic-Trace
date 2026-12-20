"use client";

import { useCallback, useEffect, useState } from "react";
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
import type { TraceNode, TraceResponse, ViewState } from "@/lib/trace-types";
import { cn } from "@/lib/utils";

const VIEW_STATES: ViewState[] = ["ready", "loading", "empty", "error"];

export default function WorkspacePage() {
  const [activePresetId, setActivePresetId] = useState(
    SAMPLE_TRACE_PRESETS[0].id,
  );
  const activePreset =
    SAMPLE_TRACE_PRESETS.find((p) => p.id === activePresetId) ??
    SAMPLE_TRACE_PRESETS[0];

  const [code, setCode] = useState(activePreset.code);
  const [liveTrace, setLiveTrace] = useState<TraceResponse>(activePreset.trace);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    activePreset.trace.nodes[2]?.id ?? null,
  );
  const [selectedLine, setSelectedLine] = useState<number | null>(
    activePreset.trace.nodes[2]?.line ?? null,
  );
  const [jumpNonce, setJumpNonce] = useState(0);
  const [dryRunOpen, setDryRunOpen] = useState(false);

  const [viewState, setViewState] = useState<ViewState>("ready");
  const [backendStatus, setBackendStatus] = useState<
    "checking" | "connected" | "offline"
  >("checking");
  const [apiError, setApiError] = useState<string | null>(null);
  const [editorErrorDismissed, setEditorErrorDismissed] = useState(false);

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
    [code],
  );

  const handleSelectPreset = useCallback(async (id: string) => {
    const preset = SAMPLE_TRACE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActivePresetId(id);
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

  const handleSelectNode = (node: TraceNode | null) => {
    setSelectedNodeId(node?.id ?? null);
    setSelectedLine(node?.line ?? null);
  };

  const handleLoadSample = () => {
    handleSelectPreset(SAMPLE_TRACE_PRESETS[0].id);
  };

  const handleClearCode = () => {
    setCode("");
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      {/* Compact Workspace Top Utility Strip (36px) */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--line)] bg-[#111114] px-4 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#FF6A3D] shadow-[0_0_8px_#FF6A3D]" />
          <span className="truncate font-medium text-[#FAFAFA]">
            {activePreset.title}
          </span>
          <span className="hidden sm:inline text-[var(--subtle)]">·</span>
          <span className="hidden sm:inline truncate font-mono text-[11px] text-[var(--muted)]">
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
            className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-[var(--line2)] bg-[#09090B] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]"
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
        <div className="flex items-center gap-1.5">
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

      {/* 3-Pane Split Workspace */}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden">
        <SessionSidebar
          presets={SAMPLE_TRACE_PRESETS}
          activePresetId={activePresetId}
          historyState={viewState === "error" && apiError ? "ready" : viewState}
          onSelectPreset={handleSelectPreset}
          onNewTrace={handleClearCode}
          onRetryHistory={() => setViewState("ready")}
        />

        <main className="flex-1 min-w-0 min-h-0">
          <ResizablePanelGroup
            orientation={isDesktop ? "horizontal" : "vertical"}
          >
            <ResizablePanel
              defaultSize={48}
              minSize={28}
              border={isDesktop ? "right" : "bottom"}
            >
              <CodeEditorPane
                code={viewState === "empty" ? "" : code}
                onChangeCode={setCode}
                selectedLine={selectedLine}
                jumpNonce={jumpNonce}
                traceNodes={liveTrace.nodes}
                presets={SAMPLE_TRACE_PRESETS}
                activePresetId={activePresetId}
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

            <ResizableHandle
              orientation={isDesktop ? "horizontal" : "vertical"}
            />

            <ResizablePanel defaultSize={52} minSize={28}>
              <MisconceptionGraphPane
                trace={liveTrace}
                graphState={viewState}
                errorMessage={apiError}
                selectedNodeId={selectedNodeId}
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
