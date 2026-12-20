"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  GitFork,
  HelpCircle,
  Lock,
  MessageCircleQuestion,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SAMPLE_TRACE_PRESETS } from "@/lib/sample-traces";
import type {
  CustomTraceSession,
  TraceNode,
  TraceResponse,
} from "@/lib/trace-types";

interface TraceEntryItem {
  sessionId: string;
  sessionTitle: string;
  isCurrent: boolean;
  traceId: string;
  node: TraceNode;
}

function collectTraceItems(
  activeSessionId: string,
  activeTitle: string,
  liveTrace: TraceResponse,
  customSessions: CustomTraceSession[],
): TraceEntryItem[] {
  const items: TraceEntryItem[] = [];
  for (const node of liveTrace.nodes) {
    items.push({
      sessionId: activeSessionId,
      sessionTitle: activeTitle,
      isCurrent: true,
      traceId: liveTrace.trace_id,
      node,
    });
  }
  for (const s of customSessions) {
    if (s.id === activeSessionId || !s.trace) continue;
    for (const node of s.trace.nodes) {
      items.push({
        sessionId: s.id,
        sessionTitle: s.title,
        isCurrent: false,
        traceId: s.trace.trace_id,
        node,
      });
    }
  }
  return items;
}

interface MisconceptionsViewProps {
  activeSessionId: string;
  activeTitle: string;
  liveTrace: TraceResponse;
  customSessions: CustomTraceSession[];
  onJumpToSessionLine: (sessionId: string, line: number) => void;
  onGoToWorkspace: () => void;
}

export function MisconceptionsView({
  activeSessionId,
  activeTitle,
  liveTrace,
  customSessions,
  onJumpToSessionLine,
  onGoToWorkspace,
}: MisconceptionsViewProps) {
  const items = useMemo(
    () =>
      collectTraceItems(
        activeSessionId,
        activeTitle,
        liveTrace,
        customSessions,
      ).filter(
        (item) =>
          item.node.severity === "error" || item.node.severity === "warning",
      ),
    [activeSessionId, activeTitle, liveTrace, customSessions],
  );

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#09090B] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF6A3D]/40 bg-[#FF6A3D]/15 text-[#FF6A3D]">
              <GitFork className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-base font-semibold text-[#FAFAFA]">
                Detected Misconceptions
              </h1>
              <p className="text-xs text-[var(--muted)]">
                All error and warning anomalies across your active and saved
                traces.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[var(--line2)] bg-[#111114] px-2.5 py-1 font-mono text-[11px] text-[var(--muted)] tabular-nums">
            {items.length} finding{items.length === 1 ? "" : "s"}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114] p-8 text-center">
            <CheckCircle2 className="h-6 w-6 text-[#22C55E]" />
            <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
              No active misconceptions detected
            </p>
            <p className="max-w-sm text-xs text-[var(--muted)]">
              Run Analyze or Dry-Run Gate on Python code in Workspace to surface
              execution stalls, semantic bugs, or redundancy warnings.
            </p>
            <button
              type="button"
              onClick={onGoToWorkspace}
              className="mt-1 inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#FF6A3D] px-3.5 text-xs font-semibold text-[#09090B]"
            >
              Return to Workspace
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((item, idx) => {
              const isError = item.node.severity === "error";
              return (
                <div
                  key={`${item.sessionId}:${item.node.id}:${idx}`}
                  className="rounded-xl border border-[var(--line2)] bg-[#111114] p-4 transition-colors hover:border-[#FF6A3D]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <ShieldAlert
                        className={cn(
                          "mt-0.5 h-4 w-4 shrink-0",
                          isError ? "text-[#EF4444]" : "text-[#F59E0B]",
                        )}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                            {item.node.label}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase",
                              isError
                                ? "border-[#EF4444]/40 bg-[#EF4444]/14 text-[#EF4444]"
                                : "border-[#F59E0B]/40 bg-[#F59E0B]/14 text-[#F59E0B]",
                            )}
                          >
                            {item.node.severity}
                          </span>
                          <span className="rounded border border-[var(--line)] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-[#FF6A3D] tabular-nums">
                            L{item.node.line}
                          </span>
                          <span className="rounded border border-[var(--line)] bg-[#09090B] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                            {item.sessionTitle}
                            {item.isCurrent ? " (Active)" : ""}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
                          {item.node.summary}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onJumpToSessionLine(item.sessionId, item.node.line)
                      }
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-[#FF6A3D]/40 bg-[#FF6A3D]/12 px-3 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/22"
                    >
                      Jump to Line {item.node.line}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface SocraticProbesViewProps {
  activeSessionId: string;
  activeTitle: string;
  liveTrace: TraceResponse;
  customSessions: CustomTraceSession[];
  activeHypotheses: Record<string, string>;
  onSaveHypothesis: (
    sessionId: string,
    probeKey: string,
    thought: string,
  ) => void;
  onJumpToSessionLine: (sessionId: string, line: number) => void;
}

export function SocraticProbesView({
  activeSessionId,
  activeTitle,
  liveTrace,
  customSessions,
  activeHypotheses,
  onSaveHypothesis,
  onJumpToSessionLine,
}: SocraticProbesViewProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const items = useMemo(
    () =>
      collectTraceItems(
        activeSessionId,
        activeTitle,
        liveTrace,
        customSessions,
      ).filter(
        (item) =>
          item.node.type === "checkpoint" || item.node.type === "misconception",
      ),
    [activeSessionId, activeTitle, liveTrace, customSessions],
  );

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#09090B] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF6A3D]/40 bg-[#FF6A3D]/15 text-[#FF6A3D]">
              <MessageCircleQuestion className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-base font-semibold text-[#FAFAFA]">
                Socratic Probes &amp; Q&amp;A History
              </h1>
              <p className="text-xs text-[var(--muted)]">
                Review diagnostic questions and record or update your
                hypotheses.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[var(--line2)] bg-[#111114] px-2.5 py-1 font-mono text-[11px] text-[var(--muted)] tabular-nums">
            {items.length} probe{items.length === 1 ? "" : "s"}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-[var(--line2)] bg-[#111114] p-8 text-center">
            <HelpCircle className="mx-auto h-6 w-6 text-[var(--muted)]" />
            <p className="mt-2 font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
              No Socratic probes yet
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Run a trace in Workspace to generate diagnostic checkpoint
              questions.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((item, idx) => {
              const probeKey = `${item.traceId}:${item.node.id}`;
              const sessionHypotheses = item.isCurrent
                ? activeHypotheses
                : (customSessions.find((s) => s.id === item.sessionId)
                    ?.hypotheses ?? {});
              const savedAnswer = sessionHypotheses[probeKey];
              const draftVal =
                drafts[`${item.sessionId}:${probeKey}`] ?? savedAnswer ?? "";

              return (
                <div
                  key={`${item.sessionId}:${probeKey}:${idx}`}
                  className="rounded-xl border border-[var(--line2)] bg-[#111114] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-[family-name:var(--font-display)] text-xs font-semibold text-[#FAFAFA]">
                        {item.node.label}
                      </span>
                      <span className="rounded border border-[var(--line)] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-[#FF6A3D] tabular-nums">
                        L{item.node.line}
                      </span>
                      <span className="rounded border border-[var(--line)] bg-[#09090B] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                        {item.sessionTitle}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToSessionLine(item.sessionId, item.node.line)
                      }
                      className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[var(--line2)] bg-[#09090B] px-2.5 text-[11px] font-medium text-[#FAFAFA] hover:border-[#FF6A3D]/50 hover:text-[#FF6A3D]"
                    >
                      Jump to L{item.node.line}
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                    {item.node.summary}
                  </p>

                  {savedAnswer && (
                    <div className="mt-2.5 flex items-center gap-2 rounded-md border border-[#FF6A3D]/30 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[#FF6A3D]" />
                      <span>
                        <span className="text-[var(--muted)]">
                          Saved hypothesis:{" "}
                        </span>
                        {savedAnswer}
                      </span>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = draftVal.trim();
                      if (!trimmed) return;
                      onSaveHypothesis(item.sessionId, probeKey, trimmed);
                    }}
                    className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <input
                      type="text"
                      value={draftVal}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [`${item.sessionId}:${probeKey}`]: e.target.value,
                        }))
                      }
                      placeholder={
                        savedAnswer
                          ? "Update your hypothesis..."
                          : "Type your hypothesis..."
                      }
                      className="st-input min-h-[36px] flex-1 rounded-md px-3 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={draftVal.trim().length === 0}
                      className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#FF6A3D] px-3 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Send className="h-3 w-3" />
                      {savedAnswer ? "Update Answer" : "Save Thought"}
                    </button>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export interface LibraryPattern {
  id: string;
  presetId?: string;
  title: string;
  category: string;
  description: string;
  code: string;
}

const CATALOG_PATTERNS: LibraryPattern[] = [
  ...SAMPLE_TRACE_PRESETS.map((p) => ({
    id: p.id,
    presetId: p.id,
    title: p.title,
    category: "Built-in Preset",
    description: p.subtitle,
    code: p.code,
  })),
  {
    id: "off-by-one-loop",
    title: "Off-by-One Loop",
    category: "Index Boundary",
    description:
      "Iterating with range(len(arr) + 1) triggers an IndexError on the final step.",
    code: `arr = [10, 20, 30, 40]
total = 0
for i in range(len(arr) + 1):
    total += arr[i]
print(total)`,
  },
  {
    id: "mutable-default-arg",
    title: "Mutable Default Argument",
    category: "Reference Aliasing",
    description:
      "A default list parameter is evaluated once at def-time and shared across calls.",
    code: `def append_score(score, bucket=[]):
    bucket.append(score)
    return bucket

first = append_score(92)
second = append_score(85)
print(first, second)`,
  },
];

interface PatternLibraryViewProps {
  onLoadPattern: (pattern: LibraryPattern) => void;
}

export function PatternLibraryView({ onLoadPattern }: PatternLibraryViewProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CATALOG_PATTERNS;
    return CATALOG_PATTERNS.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#09090B] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FF6A3D]/40 bg-[#FF6A3D]/15 text-[#FF6A3D]">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-[family-name:var(--font-display)] text-base font-semibold text-[#FAFAFA]">
                Python Pattern Library
              </h1>
              <p className="text-xs text-[var(--muted)]">
                Explore classic Python misconceptions, redundancy checks, and
                sandbox guardrails.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--subtle)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search patterns..."
              className="st-input min-h-[36px] w-full rounded-md pl-8 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((pattern) => (
            <div
              key={pattern.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--line2)] bg-[#111114] p-4 transition-colors hover:border-[#FF6A3D]/45"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-[var(--line2)] bg-[#09090B] px-2 py-0.5 text-[10px] font-medium text-[#FF6A3D]">
                    {pattern.category}
                  </span>
                </div>
                <h2 className="mt-2.5 font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                  {pattern.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  {pattern.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onLoadPattern(pattern)}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-md border border-[#FF6A3D]/40 bg-[#FF6A3D]/12 px-3 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D] hover:text-[#09090B]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Load in Workspace
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
