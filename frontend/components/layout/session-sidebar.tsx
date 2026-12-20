"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  BookOpen,
  ChevronsUpDown,
  FileCode2,
  GitFork,
  History,
  LayoutDashboard,
  MessageCircleQuestion,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CustomTraceSession,
  SampleTracePreset,
  ViewState,
} from "@/lib/trace-types";

interface SessionSidebarProps {
  presets: SampleTracePreset[];
  customSessions: CustomTraceSession[];
  activeSessionId: string;
  historyState: ViewState;
  onSelectPreset: (id: string) => void;
  onSelectCustomSession: (id: string) => void;
  onDeleteCustomSession: (id: string) => void;
  onNewTrace: () => void;
  onRetryHistory: () => void;
  onChangeHistoryState?: (state: ViewState) => void;
}

const NAV_ITEMS = [
  { id: "workspace", label: "Workspace", icon: LayoutDashboard, active: true },
  { id: "misconceptions", label: "Misconceptions", icon: GitFork, active: false },
  { id: "probes", label: "Socratic Probes", icon: MessageCircleQuestion, active: false },
  { id: "library", label: "Pattern Library", icon: BookOpen, active: false },
];

export function SessionSidebar({
  presets,
  customSessions,
  activeSessionId,
  historyState,
  onSelectPreset,
  onSelectCustomSession,
  onDeleteCustomSession,
  onNewTrace,
  onRetryHistory,
}: SessionSidebarProps) {
  const [isPinned, setIsPinned] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [mobileTracesOpen, setMobileTracesOpen] = useState(false);
  const reducedMotion = useReducedMotion();

  const isExpanded = isPinned || isHovered;

  return (
    <>
    <motion.aside
      aria-label="Primary sidebar"
      initial={false}
      animate={{ width: isExpanded ? 240 : 48 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { type: "tween", ease: "easeOut", duration: 0.2 }
      }
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="relative z-30 hidden md:flex h-full shrink-0 flex-col border-r border-[var(--line2)] bg-[#111114] text-[var(--muted)] select-none"
    >
      {/* Header (48px, 1px bottom border) */}
      <div className="flex h-12 w-full shrink-0 items-center justify-between border-b border-[var(--line)] px-2">
        <button
          type="button"
          className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          title="SocraticTrace Workspace"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FF6A3D]/15 text-[#FF6A3D] border border-[#FF6A3D]/40">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          {isExpanded && (
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[#FAFAFA]">
                SocraticTrace
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--subtle)]" />
            </span>
          )}
        </button>

        {isExpanded && (
          <button
            type="button"
            onClick={() => setIsPinned((p) => !p)}
            aria-label={isPinned ? "Unpin sidebar" : "Pin sidebar open"}
            title={isPinned ? "Unpin sidebar" : "Pin sidebar open"}
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
              isPinned && "text-[#FF6A3D]",
            )}
          >
            {isPinned ? (
              <PanelLeftClose className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Primary Navigation */}
      <div className="flex flex-1 flex-col overflow-y-auto p-2 gap-3">
        <nav aria-label="Workspace sections" className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={cn(
                  "relative flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
                  item.active
                    ? "bg-[#FAFAFA]/[0.06] text-[#FAFAFA]"
                    : "text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA]",
                )}
              >
                {item.active && (
                  <span
                    aria-hidden
                    className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-[#FF6A3D]"
                  />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    item.active ? "text-[#FF6A3D]" : "text-[var(--muted)]",
                  )}
                />
                {isExpanded && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="h-px w-full bg-[var(--line)]" />

        {/* Trace History Section with Loading / Empty / Error States */}
        <div className="flex flex-col gap-2">
          <div className="flex h-6 items-center justify-between px-2">
            <span className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[var(--subtle)]">
              <History className="h-3.5 w-3.5 shrink-0" />
              {isExpanded && <span>Traces</span>}
            </span>
            {isExpanded && (
              <button
                type="button"
                onClick={onNewTrace}
                title="New blank trace"
                className="flex h-5 w-5 items-center justify-center rounded text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {historyState === "loading" && (
            <div className="flex flex-col gap-1 px-1" aria-busy="true">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-8 w-full animate-pulse rounded-md bg-[#FAFAFA]/[0.06]"
                />
              ))}
            </div>
          )}

          {historyState === "error" && (
            <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-2 text-xs text-[#FAFAFA]">
              {isExpanded ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[#EF4444]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-medium">Failed to load traces</span>
                  </div>
                  <button
                    type="button"
                    onClick={onRetryHistory}
                    className="inline-flex h-7 items-center justify-center gap-1.5 rounded border border-[var(--line2)] bg-[#111114] px-2 text-xs font-medium text-[#FAFAFA] transition-colors hover:bg-[#FAFAFA]/[0.06]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRetryHistory}
                  title="Failed to load traces — click to retry"
                  className="flex w-full justify-center text-[#EF4444]"
                >
                  <AlertCircle className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {historyState === "empty" && (
            <div className="rounded-lg border border-dashed border-[var(--line2)] p-3 text-center">
              {isExpanded ? (
                <div className="flex flex-col items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-[var(--subtle)]" />
                  <p className="text-xs text-[var(--muted)]">
                    No saved traces yet
                  </p>
                  <button
                    type="button"
                    onClick={onNewTrace}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[#FF6A3D]/15 px-2.5 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/25"
                  >
                    <Plus className="h-3 w-3" />
                    New Trace
                  </button>
                </div>
              ) : (
                <FileCode2 className="mx-auto h-4 w-4 text-[var(--subtle)]" />
              )}
            </div>
          )}

          {historyState === "ready" && (
            <div className="flex flex-col gap-1">
              {customSessions.map((session) => {
                const selected = session.id === activeSessionId;
                return (
                  <div
                    key={session.id}
                    className={cn(
                      "group flex h-8 w-full items-center gap-1 rounded-md px-2 text-xs transition-colors",
                      selected
                        ? "bg-[#FF6A3D]/14 text-[#FAFAFA] border border-[#FF6A3D]/35"
                        : "text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] border border-transparent",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCustomSession(session.id)}
                      title={session.title}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
                    >
                      <FileCode2
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                        )}
                      />
                      {isExpanded && (
                        <span className="truncate font-medium">
                          {session.title}
                        </span>
                      )}
                    </button>
                    {isExpanded && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustomSession(session.id);
                        }}
                        aria-label={`Delete ${session.title}`}
                        title={`Delete ${session.title}`}
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--subtle)] opacity-0 transition-opacity hover:bg-[#EF4444]/15 hover:text-[#EF4444] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {customSessions.length > 0 && (
                <div className="my-1 h-px w-full bg-[var(--line)]" />
              )}

              {presets.map((preset) => {
                const selected = preset.id === activeSessionId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    title={preset.title}
                    className={cn(
                      "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
                      selected
                        ? "bg-[#FF6A3D]/14 text-[#FAFAFA] border border-[#FF6A3D]/35"
                        : "text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] border border-transparent",
                    )}
                  >
                    <FileCode2
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                      )}
                    />
                    {isExpanded && (
                      <span className="truncate font-medium">
                        {preset.title}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer (1px top border) */}
      <div className="flex flex-col gap-1 border-t border-[var(--line)] p-2">
        <button
          type="button"
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
        >
          <Settings className="h-4 w-4 shrink-0" />
          {isExpanded && <span className="truncate">Settings</span>}
        </button>
        <div className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs text-[var(--muted)]">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAFAFA]/10 text-[10px] font-semibold text-[#FAFAFA]">
            ST
          </span>
          {isExpanded && (
            <span className="truncate font-medium text-[#FAFAFA]">
              Learner Sandbox
            </span>
          )}
        </div>
      </div>
    </motion.aside>

    {/* Mobile (< 768px) Slim Bottom Navigation Bar + Slide-over Traces Sheet */}
    {mobileTracesOpen && (
      <div
        className="fixed inset-0 z-40 flex flex-col justify-end bg-[#09090B]/70 backdrop-blur-sm md:hidden"
        onClick={() => setMobileTracesOpen(false)}
      >
        <div
          className="max-h-[60vh] overflow-y-auto rounded-t-2xl border-t border-[var(--line2)] bg-[#111114] p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Saved Traces
            </span>
            <button
              type="button"
              onClick={() => {
                setMobileTracesOpen(false);
                onNewTrace();
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#FF6A3D]/15 px-3 text-xs font-medium text-[#FF6A3D]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Trace
            </button>
          </div>
          <div className="flex flex-col gap-1.5">
            {customSessions.map((session) => {
              const selected = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  className={cn(
                    "flex min-h-[40px] w-full items-center gap-2 rounded-lg border px-3 py-2 text-xs",
                    selected
                      ? "border-[#FF6A3D]/40 bg-[#FF6A3D]/14 text-[#FAFAFA]"
                      : "border-[var(--line)] bg-[#09090B] text-[var(--muted)]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCustomSession(session.id);
                      setMobileTracesOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <FileCode2
                      className={cn(
                        "h-4 w-4 shrink-0",
                        selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[#FAFAFA]">
                        {session.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        Custom trace session
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomSession(session.id)}
                    aria-label={`Delete ${session.title}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {presets.map((preset) => {
              const selected = preset.id === activeSessionId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onSelectPreset(preset.id);
                    setMobileTracesOpen(false);
                  }}
                  className={cn(
                    "flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs",
                    selected
                      ? "border-[#FF6A3D]/40 bg-[#FF6A3D]/14 text-[#FAFAFA]"
                      : "border-[var(--line)] bg-[#09090B] text-[var(--muted)]",
                  )}
                >
                  <FileCode2
                    className={cn(
                      "h-4 w-4 shrink-0",
                      selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#FAFAFA]">
                      {preset.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--muted)]">
                      {preset.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    )}

    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-12 items-center justify-around border-t border-[var(--line2)] bg-[#111114] px-2 md:hidden"
    >
      <button
        type="button"
        onClick={() => setMobileTracesOpen(false)}
        className="flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[#FF6A3D]"
      >
        <LayoutDashboard className="h-4 w-4" />
        <span>Workspace</span>
      </button>
      <button
        type="button"
        onClick={() => setMobileTracesOpen((o) => !o)}
        className={cn(
          "flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium",
          mobileTracesOpen ? "text-[#FF6A3D]" : "text-[var(--muted)]",
        )}
      >
        <History className="h-4 w-4" />
        <span>Traces</span>
      </button>
      <button
        type="button"
        onClick={onNewTrace}
        className="flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium text-[var(--muted)]"
      >
        <Plus className="h-4 w-4" />
        <span>New</span>
      </button>
    </nav>
    </>
  );
}
