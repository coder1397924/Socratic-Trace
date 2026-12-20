"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  Lock,
  Network,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  TraceNode,
  TraceResponse,
  TraceSeverity,
  ViewState,
} from "@/lib/trace-types";

type GraphFilter = "all" | "probes" | "errors";

interface MisconceptionGraphPaneProps {
  trace: TraceResponse | null;
  graphState: ViewState;
  errorMessage?: string | null;
  selectedNodeId: string | null;
  fitTrigger?: string;
  onSelectNode: (node: TraceNode | null) => void;
  onJumpToLine: (line: number) => void;
  onOpenDryRunGate: () => void;
  onRetryAnalysis: () => void;
}

const SEVERITY_STYLES: Record<
  TraceSeverity,
  { badge: string; dot: string; border: string; pillLabel: string }
> = {
  error: {
    badge: "border-[#EF4444]/40 bg-[#EF4444]/14 text-[#EF4444]",
    dot: "bg-[#EF4444]",
    border: "border-[#EF4444]/50 hover:border-[#EF4444]/80",
    pillLabel: "ERROR",
  },
  warning: {
    badge: "border-[#F59E0B]/40 bg-[#F59E0B]/14 text-[#F59E0B]",
    dot: "bg-[#F59E0B]",
    border: "border-[#F59E0B]/45 hover:border-[#F59E0B]/75",
    pillLabel: "WARNING",
  },
  success: {
    badge: "border-[#22C55E]/40 bg-[#22C55E]/14 text-[#22C55E]",
    dot: "bg-[#22C55E]",
    border: "border-[#22C55E]/40 hover:border-[#22C55E]/70",
    pillLabel: "SUCCESS",
  },
  info: {
    badge: "border-[#3B82F6]/40 bg-[#3B82F6]/14 text-[#3B82F6]",
    dot: "bg-[#3B82F6]",
    border: "border-[#3B82F6]/35 hover:border-[#3B82F6]/65",
    pillLabel: "INFO",
  },
};

function getFollowUpNudge(node: TraceNode): string {
  if (node.severity === "error") {
    return `Good—now jump to Line ${node.line} and trace the exact variable values right before this branch executes. Does your hypothesis match what Python actually evaluates there?`;
  }
  if (node.severity === "warning") {
    return `Compare your hypothesis against the local scope at Line ${node.line}. What happens if you test a single-element or boundary input?`;
  }
  if (node.severity === "success") {
    return `Verify Line ${node.line} with an edge-case input (such as an empty list or boundary value) to confirm the behavior holds.`;
  }
  return `Check Line ${node.line} in the editor—if this statement or branch were removed or simplified, would any test case behave differently?`;
}

type TraceFlowNodeData = TraceNode & {
  isSelected: boolean;
  [key: string]: unknown;
};

function TraceGraphNode({ data }: NodeProps<Node<TraceFlowNodeData>>) {
  const sev = SEVERITY_STYLES[data.severity];
  return (
    <div
      className={cn(
        "w-[248px] rounded-xl border bg-[#111114] p-3 text-left transition-all",
        data.isSelected
          ? "border-[#FF6A3D] shadow-[0_0_0_3px_rgba(255,106,61,0.18)]"
          : sev.border,
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-[var(--line2)] !bg-[#FF6A3D]"
      />
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            sev.badge,
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", sev.dot)} />
          {data.type}
        </span>
        <span className="rounded border border-[var(--line)] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--muted)]">
          L{data.line}
        </span>
      </div>
      <p className="font-[family-name:var(--font-display)] text-xs font-semibold text-[#FAFAFA]">
        {data.label}
      </p>
      <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-[var(--muted)]">
        {data.summary}
      </p>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-[var(--line2)] !bg-[#FF6A3D]"
      />
    </div>
  );
}

const NODE_TYPES = {
  traceNode: TraceGraphNode,
};

function AutoFitOnTrace({
  traceKey,
  nodeCount,
}: {
  traceKey: string;
  nodeCount: number;
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (nodeCount === 0) return;
    const raf = requestAnimationFrame(() => {
      void fitView({ padding: 0.25, duration: 250 });
    });
    return () => cancelAnimationFrame(raf);
  }, [traceKey, nodeCount, fitView]);

  return null;
}

export function MisconceptionGraphPane({
  trace,
  graphState,
  errorMessage,
  selectedNodeId,
  fitTrigger = "",
  onSelectNode,
  onJumpToLine,
  onOpenDryRunGate,
  onRetryAnalysis,
}: MisconceptionGraphPaneProps) {
  const [filter, setFilter] = useState<GraphFilter>("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const reducedMotion = useReducedMotion();

  const counts = useMemo(() => {
    const nodes = trace?.nodes ?? [];
    return {
      all: nodes.length,
      probes: nodes.filter(
        (n) => n.type === "checkpoint" || n.type === "misconception",
      ).length,
      errors: nodes.filter((n) => n.severity === "error").length,
    };
  }, [trace]);

  const filteredNodes = useMemo(() => {
    if (!trace) return [];
    if (filter === "errors") {
      return trace.nodes.filter((n) => n.severity === "error");
    }
    if (filter === "probes") {
      return trace.nodes.filter(
        (n) => n.type === "checkpoint" || n.type === "misconception",
      );
    }
    return trace.nodes;
  }, [trace, filter]);

  const flowNodes: Node<TraceFlowNodeData>[] = useMemo(() => {
    if (filteredNodes.length <= 3) {
      return filteredNodes.map((node) => ({
        id: node.id,
        type: "traceNode",
        position: node.position,
        data: {
          ...node,
          isSelected: node.id === selectedNodeId,
        },
      }));
    }

    const xGap = 320;
    const yGap = 165;
    const baseX = 360;
    const baseY = 40;
    const [rootNode, ...childNodes] = filteredNodes;
    const totalRows = Math.ceil(childNodes.length / 2);
    const rootY = baseY + ((totalRows - 1) * yGap) / 2;

    const laidOut: Node<TraceFlowNodeData>[] = [
      {
        id: rootNode.id,
        type: "traceNode",
        position: { x: 40, y: rootY },
        data: {
          ...rootNode,
          isSelected: rootNode.id === selectedNodeId,
        },
      },
    ];

    childNodes.forEach((node, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      laidOut.push({
        id: node.id,
        type: "traceNode",
        position: {
          x: baseX + col * xGap,
          y: baseY + row * yGap,
        },
        data: {
          ...node,
          isSelected: node.id === selectedNodeId,
        },
      });
    });

    return laidOut;
  }, [filteredNodes, selectedNodeId]);

  const visibleIds = useMemo(
    () => new Set(filteredNodes.map((n) => n.id)),
    [filteredNodes],
  );

  const flowEdges: Edge[] = useMemo(() => {
    if (!trace) return [];
    return trace.edges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((edge) => ({
        id: edge.id,
        type: "smoothstep",
        source: edge.source,
        target: edge.target,
        label: edge.label,
        animated: edge.animated,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: edge.animated ? "#FF6A3D" : "#52525B",
        },
        style: {
          stroke: edge.animated ? "#FF6A3D" : "rgba(250, 250, 250, 0.22)",
          strokeWidth: edge.animated ? 2 : 1.5,
        },
        labelStyle: {
          fill: "#A1A1AA",
          fontSize: 10,
          fontFamily: "var(--font-jetbrains-mono), monospace",
        },
        labelBgStyle: {
          fill: "#111114",
          fillOpacity: 0.9,
        },
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 4,
      }));
  }, [trace, visibleIds]);

  const selectedNode = useMemo(
    () => trace?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [trace, selectedNodeId],
  );

  const probeKey =
    trace && selectedNode ? `${trace.trace_id}:${selectedNode.id}` : "";
  const currentDraft = probeKey ? (drafts[probeKey] ?? "") : "";
  const lockedThought = probeKey ? submitted[probeKey] : undefined;

  const handleSubmitThought = (e: React.FormEvent) => {
    e.preventDefault();
    if (!probeKey || currentDraft.trim().length === 0) return;
    setSubmitted((prev) => ({ ...prev, [probeKey]: currentDraft.trim() }));
  };

  return (
    <section
      aria-label="Misconception Graph"
      className="flex h-full w-full flex-col bg-[#09090B]"
    >
      {/* Header (wraps cleanly on narrow screens) */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[#111114] px-3 py-2 sm:px-4 sm:py-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0 text-[#FF6A3D]" />
            <h2 className="truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[#FAFAFA]">
              Misconception Graph
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Filter graph nodes"
            className="flex items-center overflow-x-auto rounded-md border border-[var(--line2)] bg-[#09090B] p-0.5"
          >
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "probes", label: `Probes (${counts.probes})` },
                { id: "errors", label: `Errors (${counts.errors})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "min-h-[36px] sm:min-h-0 rounded px-2.5 sm:px-2 py-1 sm:py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors",
                  filter === tab.id
                    ? "bg-[#111114] text-[#FF6A3D]"
                    : "text-[var(--muted)] hover:text-[#FAFAFA]",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenDryRunGate}
          className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 shrink-0 items-center gap-1.5 rounded-md bg-[#FF6A3D] px-3 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111114]"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Dry-Run Gate
        </button>
      </header>

      {/* Main Graph Canvas + States */}
      <div className="relative flex-1 min-h-0">
        {graphState === "loading" && (
          <div className="flex h-full w-full items-center justify-center bg-[#09090B]">
            <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114] px-6 py-5 text-center">
              <span className="relative flex h-4 w-4 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF6A3D] opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF6A3D]" />
              </span>
              <p className="text-xs font-medium text-[#FAFAFA]">
                Tracing misconception graph...
              </p>
              <p className="font-mono text-[11px] text-[var(--muted)]">
                Mapping AST lines to Socratic checkpoints
              </p>
            </div>
          </div>
        )}

        {graphState === "error" && (
          <div className="flex h-full w-full items-center justify-center bg-[#09090B] p-6">
            <div className="flex max-w-xs flex-col items-center gap-3 rounded-xl border border-[#EF4444]/60 bg-[#111114] p-6 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EF4444]/15 text-[#EF4444]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                  Trace analysis failed
                </p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {errorMessage ??
                    "Unable to construct the misconception graph from the current trace payload."}
                </p>
              </div>
              <button
                type="button"
                onClick={onRetryAnalysis}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--line2)] bg-[#09090B] px-3 text-xs font-medium text-[#FAFAFA] transition-colors hover:bg-[#FAFAFA]/[0.06]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-run Analysis
              </button>
            </div>
          </div>
        )}

        {(graphState === "empty" ||
          (graphState === "ready" && (!trace || flowNodes.length === 0))) && (
          <div className="flex h-full w-full items-center justify-center bg-[#09090B] p-6">
            <div className="flex max-w-xs flex-col items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114] p-6 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line2)] bg-[#09090B] text-[var(--muted)]">
                <Network className="h-5 w-5" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                  No misconceptions mapped
                </p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Trigger the Dry-Run Gate or load a sample trace to inspect the
                  causal execution graph.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDryRunGate}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#FF6A3D]/15 px-3 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/25"
              >
                <Play className="h-3.5 w-3.5" />
                Open Dry-Run Gate
              </button>
            </div>
          </div>
        )}

        {graphState === "ready" && trace && flowNodes.length > 0 && (
          <ReactFlow<Node<TraceFlowNodeData>>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            onNodeClick={(_, node) => onSelectNode(node.data)}
            onPaneClick={() => onSelectNode(null)}
            panActivationKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            proOptions={{ hideAttribution: true }}
          >
            <AutoFitOnTrace
              traceKey={`${trace.trace_id}:${filter}:${fitTrigger}`}
              nodeCount={flowNodes.length}
            />
            <Background
              variant={BackgroundVariant.Dots}
              gap={16}
              size={1}
              color="rgba(250, 250, 250, 0.16)"
            />
            <Controls showInteractive={false} />
            <MiniMap
              className="!hidden sm:!block"
              nodeColor={(n) => {
                const d = n.data as TraceFlowNodeData;
                if (d?.severity === "error") return "#EF4444";
                if (d?.severity === "warning") return "#F59E0B";
                if (d?.severity === "success") return "#22C55E";
                return "#3B82F6";
              }}
              maskColor="rgba(9, 9, 11, 0.72)"
            />
          </ReactFlow>
        )}
      </div>

      {/* Interactive Socratic Probe Drawer */}
      <AnimatePresence>
        {selectedNode && graphState === "ready" && (
          <motion.div
            key={selectedNode.id}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
            className="max-h-[45vh] overflow-y-auto lg:max-h-none shrink-0 border-t border-[var(--line2)] bg-[#111114] px-3 py-3 sm:px-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {selectedNode.severity === "error" ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                ) : selectedNode.severity === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                ) : (
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6A3D]" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-[family-name:var(--font-display)] text-xs font-semibold text-[#FAFAFA]">
                      {selectedNode.label}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                        SEVERITY_STYLES[selectedNode.severity].badge,
                      )}
                    >
                      {SEVERITY_STYLES[selectedNode.severity].pillLabel}
                    </span>
                    <span className="rounded border border-[var(--line)] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#FF6A3D]">
                      L{selectedNode.line}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    {selectedNode.summary}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectNode(null)}
                aria-label="Close probe drawer"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-transparent text-[var(--muted)] transition-colors hover:border-[var(--line2)] hover:text-[#FAFAFA]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Hypothesis Input / Locked Thought + Follow-Up Nudge */}
            <div className="mt-3 flex flex-col gap-2">
              {!lockedThought ? (
                <form
                  onSubmit={handleSubmitThought}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="text"
                    value={currentDraft}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [probeKey]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key !== "Escape") e.stopPropagation();
                    }}
                    placeholder="Type your hypothesis before checking..."
                    className="st-input min-h-[36px] sm:min-h-0 sm:h-8 flex-1 rounded-md px-3 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={currentDraft.trim().length === 0}
                    className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#FF6A3D] px-3 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
                  >
                    <Send className="h-3 w-3" />
                    Submit Thought
                  </button>
                </form>
              ) : (
                <div className="flex flex-col gap-2 rounded-lg border border-[#FF6A3D]/35 bg-[#09090B] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--muted)]">
                      <Lock className="h-3 w-3 shrink-0 text-[#FF6A3D]" />
                      Your hypothesis:
                      <span className="text-[#FAFAFA]">&ldquo;{lockedThought}&rdquo;</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToLine(selectedNode.line)}
                      className="inline-flex min-h-[36px] sm:min-h-0 sm:h-6 shrink-0 items-center gap-1 rounded border border-[#FF6A3D]/40 bg-[#FF6A3D]/12 px-2.5 sm:px-2 text-[11px] font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/22"
                    >
                      Jump to Line {selectedNode.line}
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex items-start gap-2 text-xs leading-relaxed text-[#FAFAFA]">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6A3D]" />
                    <span>{getFollowUpNudge(selectedNode)}</span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
