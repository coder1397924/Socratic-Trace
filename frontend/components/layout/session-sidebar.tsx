"use client";

import { useEffect, useRef, useState } from "react";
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
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CustomTraceSession,
  SampleTracePreset,
  SidebarTab,
  ViewState,
} from "@/lib/trace-types";

interface SessionSidebarProps {
  presets: SampleTracePreset[];
  customSessions: CustomTraceSession[];
  activeSessionId: string;
  activeTab: SidebarTab;
  historyState: ViewState;
  backendStatus: "checking" | "connected" | "offline";
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectTab: (tab: SidebarTab) => void;
  onSelectPreset: (id: string) => void;
  onDeletePreset?: (id: string) => void;
  onRestorePresets?: () => void;
  hasDeletedPresets?: boolean;
  onSelectCustomSession: (id: string) => void;
  onRenameCustomSession: (id: string, title: string) => void;
  onDeleteCustomSession: (id: string) => void;
  onNewTrace: () => void;
  onRetryHistory: () => void;
  onOpenSettings: () => void;
  onRefreshHealth: () => void;
}

const NAV_ITEMS: Array<{
  id: SidebarTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "workspace", label: "Workspace", icon: LayoutDashboard },
  { id: "misconceptions", label: "Misconceptions", icon: GitFork },
  { id: "probes", label: "Socratic Probes", icon: MessageCircleQuestion },
  { id: "library", label: "Pattern Library", icon: BookOpen },
];

export function SessionSidebar({
  presets,
  customSessions,
  activeSessionId,
  activeTab,
  historyState,
  backendStatus,
  mobileOpen = false,
  onCloseMobile,
  onSelectTab,
  onSelectPreset,
  onDeletePreset,
  onRestorePresets,
  hasDeletedPresets = false,
  onSelectCustomSession,
  onRenameCustomSession,
  onDeleteCustomSession,
  onNewTrace,
  onRetryHistory,
  onOpenSettings,
  onRefreshHealth,
}: SessionSidebarProps) {
  const [isPinned, setIsPinned] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [suppressHover, setSuppressHover] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const sandboxRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  const isExpanded = isPinned || (isHovered && !suppressHover);

  useEffect(() => {
    if (!sandboxOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        sandboxRef.current &&
        !sandboxRef.current.contains(e.target as Node)
      ) {
        setSandboxOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [sandboxOpen]);

  const handleToggleCollapse = () => {
    if (isExpanded) {
      setIsPinned(false);
      setSuppressHover(true);
    } else {
      setSuppressHover(false);
      setIsPinned(true);
    }
  };

  const startRename = (session: CustomTraceSession) => {
    setEditingId(session.id);
    setEditingTitle(session.title);
  };

  const commitRename = () => {
    if (editingId) {
      const trimmed = editingTitle.trim();
      if (trimmed.length > 0) {
        onRenameCustomSession(editingId, trimmed);
      }
    }
    setEditingId(null);
    setEditingTitle("");
  };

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
        onMouseEnter={() => {
          setIsHovered(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          setSuppressHover(false);
        }}
        className="relative z-30 hidden md:flex h-full shrink-0 flex-col border-r border-[var(--line2)] bg-[#111114] text-[var(--muted)] select-none"
      >
        {/* Header (48px, 1px bottom border) */}
        <div className="flex h-12 w-full shrink-0 items-center justify-between border-b border-[var(--line)] px-2">
          <button
            type="button"
            onClick={() => onSelectTab("workspace")}
            className="flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
            title="SocraticTrace Workspace"
          >
            {isExpanded ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[#FAFAFA]">
                  SocraticTrace
                </span>
                <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--subtle)]" />
              </span>
            ) : (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--line2)] bg-[#09090B] font-[family-name:var(--font-display)] text-[10px] font-semibold text-[#FAFAFA]">
                ST
              </span>
            )}
          </button>

          {isExpanded && (
            <button
              type="button"
              onClick={handleToggleCollapse}
              aria-label={isPinned ? "Collapse sidebar" : "Pin sidebar open"}
              title={isPinned ? "Collapse sidebar" : "Pin sidebar open"}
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
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-2">
          <nav aria-label="Workspace sections" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  title={item.label}
                  className={cn(
                    "relative flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
                    isActive
                      ? "bg-[#FAFAFA]/[0.06] text-[#FAFAFA]"
                      : "text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA]",
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden
                      className="absolute bottom-1.5 left-0 top-1.5 w-0.5 rounded-full bg-[#FF6A3D]"
                    />
                  )}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-[#FF6A3D]" : "text-[var(--muted)]",
                    )}
                  />
                  {isExpanded && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          <div className="h-px w-full bg-[var(--line)]" />

          {/* Trace History Section */}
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
                  aria-label="Create new trace"
                  className="flex h-5 w-5 items-center justify-center rounded text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FF6A3D] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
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
                  const isEditing = editingId === session.id;
                  return (
                    <div
                      key={session.id}
                      className={cn(
                        "group flex h-8 w-full items-center gap-1 rounded-md px-2 text-xs transition-colors",
                        selected
                          ? "border border-[#FF6A3D]/35 bg-[#FF6A3D]/14 text-[#FAFAFA]"
                          : "border border-transparent text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA]",
                      )}
                    >
                      {isEditing && isExpanded ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") commitRename();
                            if (e.key === "Escape") {
                              setEditingId(null);
                              setEditingTitle("");
                            }
                          }}
                          className="st-input h-6 w-full rounded px-1.5 text-xs"
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectCustomSession(session.id)}
                            onDoubleClick={() => startRename(session)}
                            title={`${session.title} (double-click to rename)`}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
                          >
                            <FileCode2
                              className={cn(
                                "h-3.5 w-3.5 shrink-0",
                                selected
                                  ? "text-[#FF6A3D]"
                                  : "text-[var(--subtle)]",
                              )}
                            />
                            {isExpanded && (
                              <span className="truncate font-medium">
                                {session.title}
                              </span>
                            )}
                          </button>
                          {isExpanded && (
                            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startRename(session);
                                }}
                                aria-label={`Rename ${session.title}`}
                                title={`Rename ${session.title}`}
                                className="flex h-5 w-5 items-center justify-center rounded text-[var(--subtle)] hover:bg-[#FAFAFA]/10 hover:text-[#FAFAFA]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteCustomSession(session.id);
                                }}
                                aria-label={`Delete ${session.title}`}
                                title={`Delete ${session.title}`}
                                className="flex h-5 w-5 items-center justify-center rounded text-[var(--subtle)] hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {customSessions.length > 0 && presets.length > 0 && (
                  <div className="my-1 h-px w-full bg-[var(--line)]" />
                )}

                {presets.map((preset) => {
                  const selected = preset.id === activeSessionId;
                  return (
                    <div
                      key={preset.id}
                      className={cn(
                        "group flex h-8 w-full items-center gap-1 rounded-md px-2 text-xs transition-colors",
                        selected
                          ? "border border-[#FF6A3D]/35 bg-[#FF6A3D]/14 text-[#FAFAFA]"
                          : "border border-transparent text-[var(--muted)] hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPreset(preset.id)}
                        title={preset.title}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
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
                      {isExpanded && onDeletePreset && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeletePreset(preset.id);
                          }}
                          aria-label={`Delete ${preset.title}`}
                          title={`Delete ${preset.title}`}
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--subtle)] opacity-0 transition-opacity hover:bg-[#EF4444]/15 hover:text-[#EF4444] group-hover:opacity-100 focus-within:opacity-100 focus-visible:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {isExpanded && hasDeletedPresets && onRestorePresets && (
                  <button
                    type="button"
                    onClick={onRestorePresets}
                    className="mt-1 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--line2)] text-[11px] font-medium text-[var(--muted)] transition-colors hover:border-[#FF6A3D]/50 hover:text-[#FF6A3D]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore sample codes
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer (1px top border) */}
        <div
          ref={sandboxRef}
          className="relative flex flex-col gap-1 border-t border-[var(--line)] p-2"
        >
          {sandboxOpen && (
            <div className="absolute bottom-14 left-2 z-50 w-64 rounded-xl border border-[var(--line2)] bg-[#111114] p-3.5 text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#FAFAFA]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FF6A3D]" />
                  <span>Learner Sandbox</span>
                </div>
                <button
                  type="button"
                  onClick={onRefreshHealth}
                  title="Refresh backend status"
                  className="flex h-6 w-6 items-center justify-center rounded text-[var(--muted)] hover:bg-[#FAFAFA]/10 hover:text-[#FAFAFA]"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>
              <div className="mt-2.5 flex flex-col gap-2 text-[11px] leading-relaxed">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--muted)]">Backend API</span>
                  <span
                    className={cn(
                      "font-medium",
                      backendStatus === "connected"
                        ? "text-[#22C55E]"
                        : backendStatus === "offline"
                          ? "text-[#F59E0B]"
                          : "text-[var(--muted)]",
                    )}
                  >
                    {backendStatus === "connected"
                      ? "Connected"
                      : backendStatus === "offline"
                        ? "Offline"
                        : "Checking"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--muted)]">sys.settrace Cap</span>
                  <span className="font-mono text-[#FAFAFA]">
                    500 steps / 2.0s
                  </span>
                </div>
                <div>
                  <span className="text-[var(--muted)]">Allowed Stdlib: </span>
                  <span className="font-mono text-[#22C55E]">
                    math, collections, itertools, json, re, ...
                  </span>
                </div>
                <div>
                  <span className="text-[var(--muted)]">Blocked: </span>
                  <span className="font-mono text-[#EF4444]">
                    os, subprocess, sys, socket, open()
                  </span>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title="Workspace Settings"
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.04] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          >
            <Settings className="h-4 w-4 shrink-0" />
            {isExpanded && <span className="truncate">Settings</span>}
          </button>

          <button
            type="button"
            onClick={() => setSandboxOpen((o) => !o)}
            title="Learner Sandbox status & limits"
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-xs transition-colors hover:bg-[#FAFAFA]/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
              sandboxOpen ? "bg-[#FAFAFA]/[0.06] text-[#FAFAFA]" : "text-[var(--muted)]",
            )}
          >
            <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAFAFA]/10 text-[10px] font-semibold text-[#FAFAFA]">
              ST
              <span
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#111114]",
                  backendStatus === "connected"
                    ? "bg-[#22C55E]"
                    : backendStatus === "offline"
                      ? "bg-[#F59E0B]"
                      : "bg-[#52525B]",
                )}
              />
            </span>
            {isExpanded && (
              <span className="truncate font-medium text-[#FAFAFA]">
                Learner Sandbox
              </span>
            )}
          </button>
        </div>
      </motion.aside>

      {/* Mobile (< 768px) Slide-Over Navigation & Traces Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#09090B]/75 backdrop-blur-sm md:hidden"
          onClick={onCloseMobile}
        >
          <div
            role="dialog"
            aria-label="Mobile navigation and traces"
            className="flex h-full w-76 max-w-[85vw] flex-col border-r border-[var(--line2)] bg-[#111114] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <span className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                  SocraticTrace
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-[var(--muted)] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mobile Top Nav Tabs */}
            <nav className="mb-3 flex flex-col gap-1 border-b border-[var(--line)] pb-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      onCloseMobile?.();
                    }}
                    className={cn(
                      "flex min-h-[36px] items-center gap-2.5 rounded-md px-2.5 text-xs font-medium",
                      isActive
                        ? "bg-[#FF6A3D]/15 text-[#FF6A3D]"
                        : "text-[var(--muted)] hover:text-[#FAFAFA]",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Traces
              </span>
              <button
                type="button"
                onClick={() => {
                  onNewTrace();
                  onCloseMobile?.();
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#FF6A3D]/15 px-3 text-xs font-medium text-[#FF6A3D]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Trace
              </button>
            </div>

            <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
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
                        onCloseMobile?.();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <FileCode2
                        className={cn(
                          "h-4 w-4 shrink-0",
                          selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                        )}
                      />
                      <span className="truncate font-medium text-[#FAFAFA]">
                        {session.title}
                      </span>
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
                  <div
                    key={preset.id}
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
                        onSelectPreset(preset.id);
                        onCloseMobile?.();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <FileCode2
                        className={cn(
                          "h-4 w-4 shrink-0",
                          selected ? "text-[#FF6A3D]" : "text-[var(--subtle)]",
                        )}
                      />
                      <span className="truncate font-medium text-[#FAFAFA]">
                        {preset.title}
                      </span>
                    </button>
                    {onDeletePreset && (
                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        aria-label={`Delete ${preset.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {hasDeletedPresets && onRestorePresets && (
                <button
                  type="button"
                  onClick={onRestorePresets}
                  className="mt-1 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--line2)] text-xs font-medium text-[var(--muted)] hover:border-[#FF6A3D]/50 hover:text-[#FF6A3D]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore sample codes
                </button>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3">
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile?.();
                }}
                className="inline-flex min-h-[36px] items-center gap-2 rounded-md px-2 text-xs font-medium text-[var(--muted)] hover:text-[#FAFAFA]"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
              <span className="text-[11px] text-[var(--muted)]">
                Sandbox:{" "}
                <span
                  className={
                    backendStatus === "connected"
                      ? "text-[#22C55E]"
                      : "text-[#F59E0B]"
                  }
                >
                  {backendStatus === "connected" ? "Connected" : "Offline"}
                </span>
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
