"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eraser,
  FileText,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SampleTracePreset, TraceNode, ViewState } from "@/lib/trace-types";

interface CodeEditorPaneProps {
  code: string;
  onChangeCode: (value: string) => void;
  selectedLine: number | null;
  jumpNonce?: number;
  fontSize?: 12 | 14 | 16;
  traceNodes?: TraceNode[];
  presets: SampleTracePreset[];
  activePresetId?: string;
  onSelectPreset: (id: string) => void;
  onDeletePreset?: (id: string) => void;
  onRestorePresets?: () => void;
  hasDeletedPresets?: boolean;
  editorState: ViewState;
  errorMessage?: string | null;
  errorLine?: number | null;
  onDismissError: () => void;
  onSelectIssue?: (nodeId: string, line: number) => void;
  onLoadSample: () => void;
  onClearCode: () => void;
  onRunAnalysis: () => void;
  onOpenPseudocode?: () => void;
}

export function CodeEditorPane({
  code,
  onChangeCode,
  selectedLine,
  jumpNonce = 0,
  fontSize = 14,
  traceNodes = [],
  presets,
  activePresetId,
  onSelectPreset,
  onDeletePreset,
  onRestorePresets,
  hasDeletedPresets = false,
  editorState,
  errorMessage,
  errorLine,
  onDismissError,
  onSelectIssue,
  onLoadSample,
  onClearCode,
  onRunAnalysis,
  onOpenPseudocode,
}: CodeEditorPaneProps) {
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(
    null,
  );
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [issueIndex, setIssueIndex] = useState(0);
  const [issuesBannerDismissed, setIssuesBannerDismissed] = useState(false);
  const reducedMotion = useReducedMotion();

  const issueNodes = useMemo(
    () =>
      traceNodes
        .filter(
          (n) =>
            (n.severity === "error" || n.severity === "warning") &&
            n.label !== "Live Execution Skipped (Syntax Error)" &&
            n.label !== "Sandbox Policy Check",
        )
        .sort((a, b) => a.line - b.line),
    [traceNodes],
  );

  useEffect(() => {
    setIssueIndex(0);
    setIssuesBannerDismissed(false);
  }, [traceNodes]);

  const syntaxCount = issueNodes.filter((n) =>
    n.label.startsWith("Syntax Error"),
  ).length;
  const logicCount = issueNodes.length - syntaxCount;
  const activeIssue = issueNodes[issueIndex] ?? issueNodes[0] ?? null;

  const navigateIssue = (delta: number) => {
    if (issueNodes.length === 0) return;
    const nextIdx =
      (issueIndex + delta + issueNodes.length) % issueNodes.length;
    setIssueIndex(nextIdx);
    const target = issueNodes[nextIdx];
    if (target) {
      if (onSelectIssue) {
        onSelectIssue(target.id, target.line);
      } else if (editorRef.current) {
        editorRef.current.revealLineInCenter(target.line);
        editorRef.current.setPosition({ lineNumber: target.line, column: 1 });
        editorRef.current.focus();
      }
    }
  };

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(".monaco-editor, input, textarea, [contenteditable='true']")) return;
      if (e.key === "Escape") {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [dropdownOpen]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    monaco.editor.defineTheme("socratic-dark", {
      base: "vs-dark",
      inherit: true,
      rules: [
        { token: "", foreground: "FAFAFA", background: "09090B" },
        { token: "comment", foreground: "71717A", fontStyle: "italic" },
        { token: "keyword", foreground: "FF6A3D" },
        { token: "string", foreground: "22C55E" },
        { token: "number", foreground: "F59E0B" },
      ],
      colors: {
        "editor.background": "#09090B",
        "editor.foreground": "#FAFAFA",
        "editor.lineHighlightBackground": "#111114",
        "editorLineNumber.foreground": "#52525B",
        "editorLineNumber.activeForeground": "#FF6A3D",
        "editorCursor.foreground": "#FF6A3D",
        "editor.selectionBackground": "#FF6A3D33",
        "editorGutter.background": "#09090B",
      },
    });
    monaco.editor.setTheme("socratic-dark");
    decorationsRef.current = editor.createDecorationsCollection([]);
  };

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const collection = decorationsRef.current;
    if (!editor || !monaco || !collection) return;

    const decorations: Monaco.editor.IModelDeltaDecoration[] = traceNodes
      .filter((n) => n.line > 0 && n.severity !== "info")
      .map((n) => ({
        range: new monaco.Range(n.line, 1, n.line, 1),
        options: {
          isWholeLine: true,
          className:
            n.severity === "error"
              ? "st-error-line"
              : n.severity === "warning"
                ? "st-warning-line"
                : "st-success-line",
          linesDecorationsClassName:
            n.severity === "error"
              ? "st-error-line-gutter"
              : n.severity === "warning"
                ? "st-warning-line-gutter"
                : "st-success-line-gutter",
          hoverMessage: { value: `**${n.label}**\n\n${n.summary}` },
        },
      }));

    if (selectedLine && selectedLine > 0) {
      const selectedNode = traceNodes.find((n) => n.line === selectedLine);
      const isSelectedError = selectedNode?.severity === "error";
      decorations.push({
        range: new monaco.Range(selectedLine, 1, selectedLine, 1),
        options: {
          isWholeLine: true,
          className: isSelectedError ? "st-error-line" : "st-selected-line",
          linesDecorationsClassName: isSelectedError
            ? "st-error-line-gutter"
            : "st-selected-line-gutter",
        },
      });
      editor.revealLineInCenter(selectedLine);
    }

    collection.set(decorations);
  }, [selectedLine, traceNodes]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !selectedLine || jumpNonce === 0) return;
    editor.revealLineInCenter(selectedLine);
    editor.setPosition({ lineNumber: selectedLine, column: 1 });
    editor.focus();
  }, [jumpNonce, selectedLine]);

  const jumpToErrorLine = () => {
    if (!editorRef.current || !errorLine) return;
    editorRef.current.revealLineInCenter(errorLine);
    editorRef.current.setPosition({ lineNumber: errorLine, column: 1 });
    editorRef.current.focus();
  };

  const isEmpty = code.trim().length === 0 || editorState === "empty";

  const handleEditorKeyEvent = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.(".monaco-editor") && e.key !== "Escape") {
      e.stopPropagation();
    }
  };

  return (
    <section
      aria-label="Python code editor"
      className="flex h-full w-full flex-col bg-[#09090B]"
      onKeyDown={handleEditorKeyEvent}
      onKeyUp={handleEditorKeyEvent}
    >
      {/* Header (wraps cleanly on narrow screens) */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[#111114] px-3 py-2 sm:px-4 sm:py-0">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="h-4 w-4 shrink-0 text-[#FF6A3D]" />
          <h2 className="truncate font-[family-name:var(--font-display)] text-sm font-semibold tracking-tight text-[#FAFAFA]">
            Source Trace
          </h2>
          <span className="rounded-md border border-[var(--line2)] bg-[#09090B] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">
            python 3.12
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRunAnalysis}
            disabled={code.trim().length === 0 || editorState === "loading"}
            className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 items-center gap-1.5 rounded-md bg-[#FF6A3D]/15 px-3 sm:px-2.5 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          >
            <Play className="h-3.5 w-3.5" />
            Analyze
          </button>
          {onOpenPseudocode && (
            <button
              type="button"
              onClick={onOpenPseudocode}
              disabled={code.trim().length === 0}
              className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 items-center gap-1.5 rounded-md border border-[var(--line2)] bg-[#09090B] px-3 sm:px-2.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF6A3D]/60 hover:bg-[#FAFAFA]/[0.06] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
            >
              <FileText className="h-3.5 w-3.5 text-[#FF6A3D]" />
              Pseudocode
            </button>
          )}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((o) => !o)}
              className={cn(
                "inline-flex min-h-[36px] sm:min-h-0 sm:h-8 items-center gap-1.5 rounded-md border bg-[#09090B] px-3 sm:px-2.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF6A3D]/60 hover:bg-[#FAFAFA]/[0.06] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]",
                dropdownOpen
                  ? "border-[#FF6A3D]"
                  : "border-[var(--line2)]",
              )}
            >
              Load Sample
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 text-[var(--muted)] transition-transform duration-150",
                  dropdownOpen && "rotate-180 text-[#FF6A3D]",
                )}
              />
            </button>

            <AnimatePresence>
              {dropdownOpen && (
                <motion.div
                  role="menu"
                  aria-label="Sample trace presets"
                  initial={
                    reducedMotion
                      ? { opacity: 1 }
                      : { opacity: 0, y: -4, scale: 0.98 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    reducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -4, scale: 0.98 }
                  }
                  transition={{ duration: reducedMotion ? 0 : 0.15, ease: "easeOut" }}
                  className="absolute right-0 top-full z-40 mt-1.5 w-76 origin-top-right rounded-lg border border-[var(--line2)] bg-[#111114] p-1.5 shadow-xl"
                >
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--subtle)]">
                      Select Trace Preset
                    </span>
                    {hasDeletedPresets && onRestorePresets && (
                      <button
                        type="button"
                        onClick={() => onRestorePresets()}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/15"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restore
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-col gap-0.5">
                    {presets.length === 0 ? (
                      <div className="px-2.5 py-3 text-center text-[11px] text-[var(--muted)]">
                        All sample codes deleted.
                        {onRestorePresets && (
                          <button
                            type="button"
                            onClick={() => onRestorePresets()}
                            className="ml-1.5 font-medium text-[#FF6A3D] hover:underline"
                          >
                            Restore defaults
                          </button>
                        )}
                      </div>
                    ) : (
                      presets.map((preset) => {
                        const isActive = preset.id === activePresetId;
                        return (
                          <div
                            key={preset.id}
                            className={cn(
                              "group flex w-full items-center gap-1 rounded-md border pr-1 transition-colors",
                              isActive
                                ? "border-[#FF6A3D]/40 bg-[#FF6A3D]/12 text-[#FAFAFA]"
                                : "border-transparent text-[#FAFAFA] hover:border-[#FF6A3D]/30 hover:bg-[#FAFAFA]/[0.05]",
                            )}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setDropdownOpen(false);
                                onSelectPreset(preset.id);
                              }}
                              className="flex min-w-0 flex-1 items-start justify-between gap-2 px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
                            >
                              <div className="min-w-0 flex-1">
                                <p
                                  className={cn(
                                    "truncate text-xs font-medium",
                                    isActive
                                      ? "text-[#FF6A3D]"
                                      : "text-[#FAFAFA] group-hover:text-[#FF6A3D]",
                                  )}
                                >
                                  {preset.title}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                                  {preset.subtitle}
                                </p>
                              </div>
                              {isActive && (
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6A3D]" />
                              )}
                            </button>
                            {onDeletePreset && (
                              <button
                                type="button"
                                aria-label={`Delete ${preset.title}`}
                                title={`Delete ${preset.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeletePreset(preset.id);
                                }}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--subtle)] transition-colors hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <button
            type="button"
            onClick={onClearCode}
            disabled={code.trim().length === 0}
            className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 items-center gap-1.5 rounded-md border border-[var(--line2)] bg-[#09090B] px-3 sm:px-2.5 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </header>

      {/* Diagnostic Banner (API Error OR Multi-Issue Summary with Prev/Next) */}
      {editorState === "error" && errorMessage ? (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2 text-[#FAFAFA]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
            <span className="truncate font-mono">{errorMessage}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {errorLine && (
              <button
                type="button"
                onClick={jumpToErrorLine}
                className="rounded border border-[#EF4444]/40 bg-[#111114] px-2 py-0.5 text-[11px] font-medium text-[#FAFAFA] hover:bg-[#EF4444]/20"
              >
                Jump to L{errorLine}
              </button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-[var(--muted)] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : !issuesBannerDismissed && issueNodes.length > 0 && activeIssue ? (
        <div
          role="status"
          className={cn(
            "flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 sm:px-4 text-xs",
            syntaxCount > 0
              ? "border-[#EF4444]/40 bg-[#EF4444]/10"
              : "border-[#F59E0B]/40 bg-[#F59E0B]/10",
          )}
        >
          <div className="flex min-w-0 items-center gap-2 text-[#FAFAFA]">
            <AlertTriangle
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                syntaxCount > 0 ? "text-[#EF4444]" : "text-[#F59E0B]",
              )}
            />
            <span className="font-medium">
              Found {issueNodes.length} issue{issueNodes.length === 1 ? "" : "s"}
              <span className="ml-1 text-[var(--muted)] font-normal">
                (
                {[
                  syntaxCount > 0 ? `${syntaxCount} Syntax` : null,
                  logicCount > 0 ? `${logicCount} Logic/Static` : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
                )
              </span>
            </span>
            <span className="hidden sm:inline text-[var(--subtle)]">·</span>
            <span className="hidden sm:inline truncate font-mono text-[11px] text-[var(--muted)]">
              {activeIssue.label}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded border border-[var(--line2)] bg-[#111114] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#FF6A3D]">
              L{activeIssue.line} · {issueIndex + 1}/{issueNodes.length}
            </span>
            <button
              type="button"
              onClick={() => navigateIssue(-1)}
              aria-label="Previous issue"
              title="Previous issue"
              className="flex h-6 w-6 items-center justify-center rounded border border-[var(--line2)] bg-[#111114] text-[#FAFAFA] hover:border-[#FF6A3D]/60"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => navigateIssue(1)}
              aria-label="Next issue"
              title="Next issue"
              className="flex h-6 w-6 items-center justify-center rounded border border-[var(--line2)] bg-[#111114] text-[#FAFAFA] hover:border-[#FF6A3D]/60"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIssuesBannerDismissed(true)}
              aria-label="Dismiss issues banner"
              className="rounded p-0.5 text-[var(--muted)] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Editor Body */}
      <div className="relative flex-1 min-h-0">
        {editorState === "loading" ? (
          <div className="flex h-full w-full items-center justify-center bg-[#09090B] p-6">
            <div className="flex items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114] px-4 py-3 text-xs text-[var(--muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[#FF6A3D]" />
              <span>Initializing Monaco editor...</span>
            </div>
          </div>
        ) : (
          <>
            <Editor
              height="100%"
              language="python"
              theme="socratic-dark"
              value={code}
              onChange={(val) => onChangeCode(val ?? "")}
              onMount={handleMount}
              loading={
                <div className="flex h-full w-full items-center justify-center bg-[#09090B]">
                  <div className="flex items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114] px-4 py-3 text-xs text-[var(--muted)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#FF6A3D]" />
                    <span>Initializing editor...</span>
                  </div>
                </div>
              }
              options={{
                fontFamily: "var(--font-jetbrains-mono), monospace",
                fontSize,
                lineHeight: 22,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                padding: { top: 16, bottom: 16 },
                smoothScrolling: true,
                cursorBlinking: "smooth",
                renderLineHighlight: "all",
                automaticLayout: true,
              }}
            />

            {/* Empty State Overlay */}
            {isEmpty && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 rounded-xl border border-[var(--line2)] bg-[#111114]/95 p-6 text-center backdrop-blur-sm">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line2)] bg-[#09090B] text-[#FF6A3D]">
                    <Code2 className="h-5 w-5" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <p className="font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]">
                      No Python code loaded
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--muted)]">
                      Paste student code here or load a sample trace to begin
                      mapping misconceptions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#FF6A3D]/15 px-3 text-xs font-medium text-[#FF6A3D] transition-colors hover:bg-[#FF6A3D]/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
                  >
                    Load Sample
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
