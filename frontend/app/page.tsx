"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import { SettingsModal } from "@/components/workspace/settings-modal";
import {
  MisconceptionsView,
  PatternLibraryView,
  SocraticProbesView,
  type LibraryPattern,
} from "@/components/workspace/sidebar-views";
import { SAMPLE_TRACE_PRESETS } from "@/lib/sample-traces";
import {
  checkBackendHealth,
  evaluateSocraticAnswer,
  fetchTraceAnalysis,
} from "@/lib/trace-api";
import type {
  CustomTraceSession,
  EvaluateHistoryTurn,
  ProbeThreadTurn,
  SidebarTab,
  TraceNode,
  TraceResponse,
  ViewState,
  WorkspaceSettings,
} from "@/lib/trace-types";
import { cn } from "@/lib/utils";

const VIEW_STATES: ViewState[] = ["ready", "loading", "empty", "error"];
const CUSTOM_SESSIONS_STORAGE_KEY = "socratic-trace:custom-sessions:v1";
const PRESET_HYPOTHESES_STORAGE_KEY = "socratic-trace:preset-hypotheses:v1";
const PROBE_THREADS_STORAGE_KEY = "socratic-trace:probe-threads:v1";
const SETTINGS_STORAGE_KEY = "socratic-trace:settings:v1";

const DEFAULT_SETTINGS: WorkspaceSettings = {
  strictRedundancy: true,
  editorFontSize: 14,
  autoOpenProbeDrawer: true,
};

function hashCodeStr(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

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
  const [presetHypotheses, setPresetHypotheses] = useState<
    Record<string, Record<string, string>>
  >({});
  const [probeThreads, setProbeThreads] = useState<
    Record<string, ProbeThreadTurn[]>
  >({});
  const [evaluatingKey, setEvaluatingKey] = useState<string | null>(null);
  const [evaluateError, setEvaluateError] = useState<string | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [storageHydrated, setStorageHydrated] = useState(false);

  const [activeTab, setActiveTab] = useState<SidebarTab>("workspace");
  const [activeSessionId, setActiveSessionId] = useState(
    SAMPLE_TRACE_PRESETS[0].id,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  const refreshHealth = useCallback(() => {
    setBackendStatus("checking");
    void checkBackendHealth().then((ok) => {
      setBackendStatus(ok ? "connected" : "offline");
    });
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    try {
      let loadedCustomIds = new Set<string>();
      const rawSessions = window.localStorage.getItem(
        CUSTOM_SESSIONS_STORAGE_KEY,
      );
      if (rawSessions) {
        const parsed = JSON.parse(rawSessions) as CustomTraceSession[];
        if (Array.isArray(parsed)) {
          setCustomSessions(parsed);
          loadedCustomIds = new Set(parsed.map((s) => s.id));
        }
      }
      // Reset unsaved preset Q&A on hard refresh; only restore threads for saved custom sessions
      const rawThreads = window.localStorage.getItem(PROBE_THREADS_STORAGE_KEY);
      if (rawThreads) {
        const parsedThreads = JSON.parse(rawThreads) as Record<
          string,
          ProbeThreadTurn[]
        >;
        if (parsedThreads && typeof parsedThreads === "object") {
          const filtered: Record<string, ProbeThreadTurn[]> = {};
          for (const [k, v] of Object.entries(parsedThreads)) {
            const sessionPrefix = k.split(":")[0];
            if (loadedCustomIds.has(sessionPrefix)) {
              filtered[k] = v;
            }
          }
          setProbeThreads(filtered);
        }
      }
      const rawSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (rawSettings) {
        const parsedSettings = JSON.parse(rawSettings) as Partial<WorkspaceSettings>;
        setSettings({ ...DEFAULT_SETTINGS, ...parsedSettings });
      }
    } catch {
      // ignore localStorage read errors
    } finally {
      setStorageHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!storageHydrated) return;
    try {
      window.localStorage.setItem(
        CUSTOM_SESSIONS_STORAGE_KEY,
        JSON.stringify(customSessions),
      );
      window.localStorage.setItem(
        PRESET_HYPOTHESES_STORAGE_KEY,
        JSON.stringify(presetHypotheses),
      );
      window.localStorage.setItem(
        PROBE_THREADS_STORAGE_KEY,
        JSON.stringify(probeThreads),
      );
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(settings),
      );
    } catch {
      // ignore localStorage write errors
    }
  }, [
    customSessions,
    presetHypotheses,
    probeThreads,
    settings,
    storageHydrated,
  ]);

  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const displayedTrace = useMemo<TraceResponse>(() => {
    if (settings.strictRedundancy) return liveTrace;
    const keptNodes = liveTrace.nodes.filter(
      (n) => !(n.type === "checkpoint" && n.severity === "info"),
    );
    const keptIds = new Set(keptNodes.map((n) => n.id));
    return {
      ...liveTrace,
      nodes: keptNodes,
      edges: liveTrace.edges.filter(
        (e) => keptIds.has(e.source) && keptIds.has(e.target),
      ),
    };
  }, [liveTrace, settings.strictRedundancy]);

  const runLiveTrace = useCallback(
    async ({
      openModal = false,
      codeOverride,
      sessionIdOverride,
    }: {
      openModal?: boolean;
      codeOverride?: string;
      sessionIdOverride?: string;
    } = {}) => {
      const targetCode = codeOverride ?? code;
      const targetSessionId = sessionIdOverride ?? activeSessionId;

      if (targetCode.trim().length === 0) {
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
        const result = await fetchTraceAnalysis(targetCode);
        setBackendStatus("connected");
        setLiveTrace(result);
        // Clear stale threads for this session when re-analyzing modified code
        setProbeThreads((prev) => {
          const next: Record<string, ProbeThreadTurn[]> = {};
          const activePrefix = `${targetSessionId}:${hashCodeStr(targetCode)}:`;
          for (const [k, v] of Object.entries(prev)) {
            if (!k.startsWith(`${targetSessionId}:`) || k.startsWith(activePrefix)) {
              next[k] = v;
            }
          }
          return next;
        });
        setCustomSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? { ...s, code: targetCode, trace: result }
              : s,
          ),
        );
        if (settings.autoOpenProbeDrawer) {
          const focusNode =
            result.nodes.find((n) => n.severity === "error") ??
            result.nodes.find((n) => n.severity === "warning") ??
            result.nodes[0];
          setSelectedNodeId(focusNode?.id ?? null);
          setSelectedLine(focusNode?.line ?? null);
        } else {
          setSelectedNodeId(null);
          setSelectedLine(null);
        }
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
    [code, activeSessionId, settings.autoOpenProbeDrawer],
  );

  const handleSelectPreset = useCallback(
    async (id: string) => {
      const preset = SAMPLE_TRACE_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      setActiveTab("workspace");
      setActiveSessionId(id);
      setCode(preset.code);
      setSelectedNodeId(null);
      setSelectedLine(null);
      setLiveTrace(emptyTrace(preset.trace.trace_id));
      setProbeThreads((prev) => {
        const next: Record<string, ProbeThreadTurn[]> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(`${id}:`)) next[k] = v;
        }
        return next;
      });
      setApiError(null);
      setViewState("ready");
      setEditorErrorDismissed(false);

      try {
        const liveResult = await fetchTraceAnalysis(preset.code);
        setBackendStatus("connected");
        setLiveTrace(liveResult);
        if (settings.autoOpenProbeDrawer) {
          const focusNode =
            liveResult.nodes.find((n) => n.severity === "error") ??
            liveResult.nodes.find((n) => n.severity === "warning") ??
            liveResult.nodes[0];
          setSelectedNodeId(focusNode?.id ?? null);
          setSelectedLine(focusNode?.line ?? null);
        }
      } catch {
        setBackendStatus("offline");
        setLiveTrace(preset.trace);
        if (settings.autoOpenProbeDrawer) {
          const fallbackNode =
            preset.trace.nodes.find((n) => n.severity === "error") ??
            preset.trace.nodes.find((n) => n.severity === "warning") ??
            preset.trace.nodes[0];
          setSelectedNodeId(fallbackNode?.id ?? null);
          setSelectedLine(fallbackNode?.line ?? null);
        }
      }
    },
    [settings.autoOpenProbeDrawer],
  );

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
    setActiveTab("workspace");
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
      setActiveTab("workspace");
      setActiveSessionId(id);
      setCode(session.code);
      const restoredTrace = session.trace ?? emptyTrace(id);
      setLiveTrace(restoredTrace);
      if (settings.autoOpenProbeDrawer) {
        const focusNode =
          restoredTrace.nodes.find((n) => n.severity === "error") ??
          restoredTrace.nodes.find((n) => n.severity === "warning") ??
          restoredTrace.nodes[0];
        setSelectedNodeId(focusNode?.id ?? null);
        setSelectedLine(focusNode?.line ?? null);
      } else {
        setSelectedNodeId(null);
        setSelectedLine(null);
      }
      setApiError(null);
      setEditorErrorDismissed(false);
      setViewState("ready");
    },
    [customSessions, settings.autoOpenProbeDrawer],
  );

  const handleRenameCustomSession = useCallback((id: string, title: string) => {
    setCustomSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title } : s)),
    );
  }, []);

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

  const handleResetSavedTraces = useCallback(() => {
    setCustomSessions([]);
    setPresetHypotheses({});
    setProbeThreads({});
    try {
      window.localStorage.removeItem(CUSTOM_SESSIONS_STORAGE_KEY);
      window.localStorage.removeItem(PRESET_HYPOTHESES_STORAGE_KEY);
      window.localStorage.removeItem(PROBE_THREADS_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSettingsOpen(false);
    void handleSelectPreset(SAMPLE_TRACE_PRESETS[0].id);
  }, [handleSelectPreset]);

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

  const handleSaveHypothesisForSession = useCallback(
    (sessionId: string, probeKey: string, thought: string) => {
      const isCustom = customSessions.some((s) => s.id === sessionId);
      if (isCustom) {
        setCustomSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? { ...s, hypotheses: { ...s.hypotheses, [probeKey]: thought } }
              : s,
          ),
        );
      } else {
        setPresetHypotheses((prev) => ({
          ...prev,
          [sessionId]: { ...(prev[sessionId] ?? {}), [probeKey]: thought },
        }));
      }
    },
    [customSessions],
  );

  const activeSessionKey = `${activeSessionId}:${hashCodeStr(code)}`;

  const getProbeKey = useCallback(
    (sessionId: string, traceId: string, nodeId: string) => {
      const sessionCode =
        sessionId === activeSessionId
          ? code
          : (customSessions.find((s) => s.id === sessionId)?.code ?? "");
      return `${sessionId}:${hashCodeStr(sessionCode || traceId)}:${nodeId}`;
    },
    [activeSessionId, code, customSessions],
  );

  const handleClearThread = useCallback((probeKey: string) => {
    setProbeThreads((prev) => {
      const next = { ...prev };
      delete next[probeKey];
      return next;
    });
  }, []);

  const handleEvaluateSessionNode = useCallback(
    async (
      sessionId: string,
      traceId: string,
      node: TraceNode,
      userAnswer: string,
    ) => {
      const probeKey = getProbeKey(sessionId, traceId, node.id);
      const existing = probeThreads[probeKey] ?? [];
      const history: EvaluateHistoryTurn[] = [];
      for (const turn of existing) {
        history.push({ role: "user", content: turn.userAnswer });
        history.push({
          role: "assistant",
          content:
            turn.evaluation.follow_up_question ?? turn.evaluation.feedback,
        });
      }

      const sessionCode =
        sessionId === activeSessionId
          ? code
          : (customSessions.find((s) => s.id === sessionId)?.code ?? code);

      setEvaluatingKey(probeKey);
      setEvaluateError(null);
      try {
        const evaluation = await evaluateSocraticAnswer({
          code: sessionCode,
          line: node.line,
          node_title: node.label,
          question: node.summary,
          user_answer: userAnswer,
          trace_context: node.summary,
          history,
        });
        const newTurn: ProbeThreadTurn = {
          id: `turn_${Date.now()}`,
          userAnswer,
          evaluation,
          createdAt: Date.now(),
        };
        setProbeThreads((prev) => ({
          ...prev,
          [probeKey]: [...(prev[probeKey] ?? []), newTurn],
        }));
        handleSaveHypothesisForSession(sessionId, probeKey, userAnswer);
      } catch (err) {
        setEvaluateError(
          err instanceof Error
            ? err.message
            : "Failed to evaluate your hypothesis.",
        );
      } finally {
        setEvaluatingKey(null);
      }
    },
    [
      getProbeKey,
      probeThreads,
      activeSessionId,
      code,
      customSessions,
      handleSaveHypothesisForSession,
    ],
  );
  const handleJumpToSessionLine = useCallback(
    (sessionId: string, line: number) => {
      if (sessionId !== activeSessionId) {
        const custom = customSessions.find((s) => s.id === sessionId);
        if (custom) {
          handleSelectCustomSession(custom.id);
        }
      }
      setActiveTab("workspace");
      if (!isDesktop) setMobileTab("code");
      setSelectedLine(line);
      setJumpNonce((n) => n + 1);
    },
    [activeSessionId, customSessions, handleSelectCustomSession, isDesktop],
  );

  const handleLoadPattern = useCallback(
    (pattern: LibraryPattern) => {
      if (pattern.presetId) {
        void handleSelectPreset(pattern.presetId);
        return;
      }
      const id = `custom_${Date.now()}_pattern`;
      const newSession: CustomTraceSession = {
        id,
        title: pattern.title,
        code: pattern.code,
        trace: null,
        hypotheses: {},
        createdAt: Date.now(),
      };
      setCustomSessions((prev) => [...prev, newSession]);
      setActiveTab("workspace");
      setActiveSessionId(id);
      setCode(pattern.code);
      setLiveTrace(emptyTrace(id));
      setSelectedNodeId(null);
      setSelectedLine(null);
      if (!isDesktop) setMobileTab("code");
      void runLiveTrace({
        openModal: false,
        codeOverride: pattern.code,
        sessionIdOverride: id,
      });
    },
    [handleSelectPreset, isDesktop, runLiveTrace],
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
    setProbeThreads((prev) => {
      const next: Record<string, ProbeThreadTurn[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${activeSessionId}:`)) next[k] = v;
      }
      return next;
    });
    setSelectedNodeId(null);
    setSelectedLine(null);
    setApiError(null);
  };

  const handleConfirmDryRun = () => {
    setDryRunOpen(false);
  };

  const activeHypotheses = activeCustomSession
    ? activeCustomSession.hypotheses
    : (presetHypotheses[activeSessionId] ?? {});

  const effectiveEditorState: ViewState =
    viewState === "error" && editorErrorDismissed ? "ready" : viewState;

  const editorBannerMessage =
    effectiveEditorState === "error"
      ? (apiError ?? "IndentationError: unexpected indent on line 5")
      : null;

  const editorBannerLine = effectiveEditorState === "error" ? 5 : null;

  return (
    <div className="flex min-h-screen lg:h-screen w-full max-w-full flex-col overflow-x-hidden overflow-y-auto lg:overflow-hidden bg-[#09090B] text-[#FAFAFA]">
      {/* Compact Workspace Top Utility Strip */}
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
            {displayedTrace.trace_id}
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

        {/* UI State Switcher */}
        <div className="hidden md:flex items-center gap-1.5">
          <span className="text-[11px] text-[var(--subtle)]">State:</span>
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

      {/* Mobile & Tablet (< 1024px) Segmented Tab Switcher (Workspace only) */}
      {!isDesktop && activeTab === "workspace" && (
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
                  ? "border border-[#FF6A3D]/35 bg-[#111114] text-[#FF6A3D]"
                  : "border border-transparent text-[var(--muted)] hover:text-[#FAFAFA]",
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
                  ? "border border-[#FF6A3D]/35 bg-[#111114] text-[#FF6A3D]"
                  : "border border-transparent text-[var(--muted)] hover:text-[#FAFAFA]",
              )}
            >
              <span>Graph</span>
              <span className="rounded-full bg-[#FAFAFA]/10 px-1.5 py-0.5 text-[10px] text-[#FAFAFA]">
                {displayedTrace.nodes.length}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 3-Pane Split Workspace / Sidebar Views */}
      <div className="flex flex-1 flex-col md:flex-row lg:min-h-0 w-full lg:overflow-hidden">
        <SessionSidebar
          presets={SAMPLE_TRACE_PRESETS}
          customSessions={customSessions}
          activeSessionId={activeSessionId}
          activeTab={activeTab}
          historyState={viewState === "error" && apiError ? "ready" : viewState}
          backendStatus={backendStatus}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onSelectTab={setActiveTab}
          onSelectPreset={(id) => void handleSelectPreset(id)}
          onSelectCustomSession={handleSelectCustomSession}
          onRenameCustomSession={handleRenameCustomSession}
          onDeleteCustomSession={handleDeleteCustomSession}
          onNewTrace={handleNewTrace}
          onRetryHistory={() => setViewState("ready")}
          onOpenSettings={() => setSettingsOpen(true)}
          onRefreshHealth={refreshHealth}
        />

        <main className="flex-1 min-w-0 lg:min-h-0">
          {activeTab === "misconceptions" ? (
            <MisconceptionsView
              activeSessionId={activeSessionId}
              activeTitle={activeTitle}
              liveTrace={displayedTrace}
              customSessions={customSessions}
              onJumpToSessionLine={handleJumpToSessionLine}
              onGoToWorkspace={() => setActiveTab("workspace")}
            />
          ) : activeTab === "probes" ? (
            <SocraticProbesView
              activeSessionId={activeSessionId}
              activeTitle={activeTitle}
              liveTrace={displayedTrace}
              customSessions={customSessions}
              probeThreads={probeThreads}
              getProbeKey={getProbeKey}
              evaluatingKey={evaluatingKey}
              evaluateError={evaluateError}
              onEvaluateSessionNode={handleEvaluateSessionNode}
              onJumpToSessionLine={handleJumpToSessionLine}
            />
          ) : activeTab === "library" ? (
            <PatternLibraryView onLoadPattern={handleLoadPattern} />
          ) : isDesktop ? (
            <ResizablePanelGroup orientation="horizontal">
              <ResizablePanel defaultSize={48} minSize={28} border="right">
                <CodeEditorPane
                  code={viewState === "empty" ? "" : code}
                  onChangeCode={handleCodeChange}
                  selectedLine={selectedLine}
                  jumpNonce={jumpNonce}
                  fontSize={settings.editorFontSize}
                  traceNodes={displayedTrace.nodes}
                  presets={SAMPLE_TRACE_PRESETS}
                  activePresetId={activeSessionId}
                  onSelectPreset={(id) => void handleSelectPreset(id)}
                  editorState={effectiveEditorState}
                  errorMessage={editorBannerMessage}
                  errorLine={editorBannerLine}
                  onDismissError={() => setEditorErrorDismissed(true)}
                  onSelectIssue={(nodeId, line) => {
                    setSelectedNodeId(nodeId);
                    setSelectedLine(line);
                    setJumpNonce((n) => n + 1);
                  }}
                  onLoadSample={handleLoadSample}
                  onClearCode={handleClearCode}
                  onRunAnalysis={() => void runLiveTrace({ openModal: false })}
                />
              </ResizablePanel>

              <ResizableHandle orientation="horizontal" />

              <ResizablePanel defaultSize={52} minSize={28}>
                <MisconceptionGraphPane
                  trace={displayedTrace}
                  graphState={viewState}
                  errorMessage={apiError}
                  selectedNodeId={selectedNodeId}
                  fitTrigger="desktop"
                  sessionKey={activeSessionKey}
                  probeThreads={probeThreads}
                  evaluatingKey={evaluatingKey}
                  evaluateError={evaluateError}
                  onClearThread={handleClearThread}
                  onEvaluateNode={(node, answer) =>
                    handleEvaluateSessionNode(
                      activeSessionId,
                      displayedTrace.trace_id,
                      node,
                      answer,
                    )
                  }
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
            <div className="flex w-full flex-col">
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
                  fontSize={settings.editorFontSize}
                  traceNodes={displayedTrace.nodes}
                  presets={SAMPLE_TRACE_PRESETS}
                  activePresetId={activeSessionId}
                  onSelectPreset={(id) => void handleSelectPreset(id)}
                  editorState={effectiveEditorState}
                  errorMessage={editorBannerMessage}
                  errorLine={editorBannerLine}
                  onDismissError={() => setEditorErrorDismissed(true)}
                  onSelectIssue={(nodeId, line) => {
                    setSelectedNodeId(nodeId);
                    setSelectedLine(line);
                    setJumpNonce((n) => n + 1);
                  }}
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
                className={cn("w-full", mobileTab === "code" && "hidden")}
              >
                <MisconceptionGraphPane
                  trace={displayedTrace}
                  graphState={viewState}
                  errorMessage={apiError}
                  selectedNodeId={selectedNodeId}
                  fitTrigger={mobileTab}
                  sessionKey={activeSessionKey}
                  probeThreads={probeThreads}
                  evaluatingKey={evaluatingKey}
                  evaluateError={evaluateError}
                  onClearThread={handleClearThread}
                  onEvaluateNode={(node, answer) =>
                    handleEvaluateSessionNode(
                      activeSessionId,
                      displayedTrace.trace_id,
                      node,
                      answer,
                    )
                  }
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
        traceId={displayedTrace.trace_id}
        checks={displayedTrace.gate_checks}
        gateState={viewState}
        errorMessage={apiError}
        onRetry={() => void runLiveTrace({ openModal: true })}
        onConfirmExecute={handleConfirmDryRun}
      />

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={setSettings}
        customSessionCount={customSessions.length}
        onResetSavedTraces={handleResetSavedTraces}
      />
    </div>
  );
}
