"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { PseudocodeResponse, TraceNode } from "@/lib/trace-types";

interface PseudocodeModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  loading: boolean;
  errorMessage: string | null;
  data: PseudocodeResponse | null;
  traceNodes?: TraceNode[];
  onRetry: () => void;
  onJumpToLine?: (line: number) => void;
}

const PSEUDO_LANG_ID = "socratic-pseudocode";
const PSEUDO_THEME_ID = "socratic-pseudo-dark";

function registerPseudocodeLanguage(monaco: typeof Monaco) {
  if (!monaco.languages.getLanguages().some((l) => l.id === PSEUDO_LANG_ID)) {
    monaco.languages.register({ id: PSEUDO_LANG_ID });
    monaco.languages.setMonarchTokensProvider(PSEUDO_LANG_ID, {
      keywords: [
        "DEFINE",
        "FUNCTION",
        "ASYNC",
        "CLASS",
        "IMPORT",
        "FROM",
        "SET",
        "TO",
        "DECLARE",
        "INCREASE",
        "DECREASE",
        "MULTIPLY",
        "DIVIDE",
        "FLOOR-DIVIDE",
        "MOD",
        "RAISE",
        "UPDATE",
        "BY",
        "IF",
        "THEN",
        "ELSE",
        "REPEAT",
        "WHILE",
        "FOR",
        "EACH",
        "IN",
        "WHEN",
        "LOOP",
        "ENDS",
        "NORMALLY",
        "RETURN",
        "EXIT",
        "SKIP",
        "NEXT",
        "ITERATION",
        "DO",
        "NOTHING",
        "ERROR",
        "CHECK",
        "THAT",
        "TRY",
        "ON",
        "NO",
        "FINALLY",
        "OPEN",
        "USE",
        "EVALUATE",
        "DELETE",
        "GLOBAL",
        "NONLOCAL",
        "AND",
        "OR",
        "NOT",
        "SYNTAX",
        "call",
        "list",
        "dict",
        "set",
      ],
      tokenizer: {
        root: [
          [/\/\/.*$/, "comment"],
          [/#.*$/, "comment"],
          [/"([^"\\]|\\.)*"/, "string"],
          [/'([^'\\]|\\.)*'/, "string"],
          [/\b\d+(\.\d+)?\b/, "number"],
          [/\b[A-Za-z][A-Za-z0-9_-]*\b/, { cases: { "@keywords": "keyword", "@default": "identifier" } }],
          [/[()[\]{},:=<>+\-*/%]/, "delimiter"],
        ],
      },
    });
  }

  monaco.editor.defineTheme(PSEUDO_THEME_ID, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "FF6A3D", fontStyle: "bold" },
      { token: "string", foreground: "22C55E" },
      { token: "number", foreground: "F59E0B" },
      { token: "comment", foreground: "71717A", fontStyle: "italic" },
      { token: "delimiter", foreground: "A1A1AA" },
      { token: "identifier", foreground: "FAFAFA" },
    ],
    colors: {
      "editor.background": "#09090B",
      "editor.foreground": "#FAFAFA",
      "editor.lineHighlightBackground": "#141418",
      "editorLineNumber.foreground": "#52525B",
      "editorLineNumber.activeForeground": "#FF6A3D",
      "editorCursor.foreground": "#FF6A3D",
      "editor.selectionBackground": "#FF6A3D33",
      "editorIndentGuide.background1": "#1F1F24",
    },
  });
}

function buildEditorText(data: PseudocodeResponse | null): string {
  if (!data || data.steps.length === 0) return "";
  return data.steps
    .map((step) => `${"  ".repeat(step.indent)}${step.text}`)
    .join("\n");
}

function severityRank(severity: TraceNode["severity"]): number {
  if (severity === "error") return 3;
  if (severity === "warning") return 2;
  return 0;
}

export function PseudocodeModal({
  open,
  onClose,
  loading,
  errorMessage,
  data,
  traceNodes = [],
  onRetry,
}: PseudocodeModalProps) {
  const reducedMotion = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [editedText, setEditedText] = useState<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<Monaco.editor.IEditorDecorationsCollection | null>(
    null,
  );

  const generatedText = useMemo(() => buildEditorText(data), [data]);
  const editorValue = editedText ?? generatedText;
  const isModified = editedText !== null && editedText !== generatedText;

  // Map each source line to its highest-severity issue (error / warning)
  const issueBySourceLine = useMemo(() => {
    const map = new Map<number, TraceNode>();
    for (const node of traceNodes) {
      if (node.severity !== "error" && node.severity !== "warning") continue;
      const existing = map.get(node.line);
      if (!existing || severityRank(node.severity) > severityRank(existing.severity)) {
        map.set(node.line, node);
      }
    }
    return map;
  }, [traceNodes]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Apply red/amber line highlights to pseudocode lines that have errors/warnings
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const collection = decorationsRef.current;
    if (!editorReady || !editor || !monaco || !collection || !data) return;

    const decorations: Monaco.editor.IModelDeltaDecoration[] = [];
    let firstErrorLine: number | null = null;

    if (data.status === "error" && data.steps.length > 0) {
      decorations.push({
        range: new monaco.Range(1, 1, 1, 1),
        options: {
          isWholeLine: true,
          className: "st-error-line",
          linesDecorationsClassName: "st-error-line-gutter",
          hoverMessage: { value: data.summary },
        },
      });
      firstErrorLine = 1;
    } else if (!isModified) {
      data.steps.forEach((step, idx) => {
        const node = issueBySourceLine.get(step.line);
        if (!node) return;
        const editorLine = idx + 1;
        const isError = node.severity === "error";
        decorations.push({
          range: new monaco.Range(editorLine, 1, editorLine, 1),
          options: {
            isWholeLine: true,
            className: isError ? "st-error-line" : "st-warning-line",
            linesDecorationsClassName: isError
              ? "st-error-line-gutter"
              : "st-warning-line-gutter",
            hoverMessage: { value: `**${node.label}**` },
          },
        });
        if (isError && firstErrorLine === null) {
          firstErrorLine = editorLine;
        }
      });
    }

    collection.set(decorations);
    if (firstErrorLine !== null) {
      editor.revealLineInCenter(firstErrorLine);
    }
  }, [data, editorReady, isModified, issueBySourceLine]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    registerPseudocodeLanguage(monaco);
    const model = editor.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, PSEUDO_LANG_ID);
    }
    monaco.editor.setTheme(PSEUDO_THEME_ID);
    decorationsRef.current = editor.createDecorationsCollection([]);
    setEditorReady(true);
  };

  const handleCopy = async () => {
    if (!editorValue.trim()) return;
    try {
      await navigator.clipboard.writeText(editorValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleClose = () => {
    setEditedText(null);
    setEditorReady(false);
    decorationsRef.current = null;
    editorRef.current = null;
    onClose();
  };

  const handleRetry = () => {
    setEditedText(null);
    onRetry();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pseudocode-modal-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            onClick={handleClose}
            className="absolute inset-0 bg-[#09090B]/80 backdrop-blur-sm"
          />

          {/* Dialog Card */}
          <motion.div
            initial={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
            className="relative z-10 flex h-[80vh] max-h-[680px] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--line2)] bg-[#111114] shadow-2xl"
          >
            {/* Header */}
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line2)] bg-[#09090B] text-[#FF6A3D]">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="pseudocode-modal-title"
                      className="truncate font-[family-name:var(--font-display)] text-sm font-semibold text-[#FAFAFA]"
                    >
                      pseudocode.txt
                    </h2>
                    {isModified && (
                      <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#F59E0B]">
                        edited
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">
                    Highlighted lines mark errors in your current code
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {isModified && (
                  <button
                    type="button"
                    onClick={() => setEditedText(null)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line2)] bg-[#09090B] px-2.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[#FF6A3D]/60 hover:text-[#FAFAFA]"
                    title="Reset to generated pseudocode"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
                {editorValue.trim() && !loading && (
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--line2)] bg-[#09090B] px-2.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF6A3D]/60 hover:bg-[#FAFAFA]/[0.06]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[var(--muted)]" />
                        Copy
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close pseudocode editor"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[var(--muted)] transition-colors hover:border-[var(--line2)] hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Editor Body */}
            <div className="relative min-h-0 flex-1 bg-[#09090B]">
              {loading && (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#FF6A3D]" />
                  <p className="text-xs font-medium text-[#FAFAFA]">
                    Translating your Python code into pseudocode...
                  </p>
                </div>
              )}

              {!loading && errorMessage && (
                <div className="flex h-full items-center justify-center p-6">
                  <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-6 text-center">
                    <AlertTriangle className="h-5 w-5 text-[#EF4444]" />
                    <p className="text-xs leading-relaxed text-[#FAFAFA]">
                      {errorMessage}
                    </p>
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--line2)] bg-[#09090B] px-3 text-xs font-medium text-[#FAFAFA] hover:bg-[#FAFAFA]/[0.06]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  </div>
                </div>
              )}

              {!loading && !errorMessage && data && data.steps.length === 0 && (
                <div className="flex h-full items-center justify-center p-6">
                  <div className="flex max-w-xs flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--line2)] p-8 text-center">
                    <FileText className="h-5 w-5 text-[var(--muted)]" />
                    <p className="text-xs font-medium text-[#FAFAFA]">
                      No code to translate yet
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      Write or load Python code in the editor, then click Pseudocode.
                    </p>
                  </div>
                </div>
              )}

              {!loading && !errorMessage && data && data.steps.length > 0 && (
                <Editor
                  height="100%"
                  defaultLanguage={PSEUDO_LANG_ID}
                  theme={PSEUDO_THEME_ID}
                  value={editorValue}
                  onChange={(val) => setEditedText(val ?? "")}
                  onMount={handleMount}
                  loading={
                    <div className="flex h-full items-center justify-center bg-[#09090B] text-xs text-[var(--muted)]">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF6A3D]" />
                      Opening text editor...
                    </div>
                  }
                  options={{
                    fontFamily: "var(--font-jetbrains-mono), monospace",
                    fontSize: 13,
                    lineHeight: 22,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    wordWrap: "on",
                    padding: { top: 14, bottom: 14 },
                    smoothScrolling: true,
                    cursorBlinking: "smooth",
                    renderLineHighlight: "all",
                    lineNumbers: "on",
                    automaticLayout: true,
                    tabSize: 2,
                    folding: false,
                  }}
                />
              )}
            </div>

            {/* Footer */}
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] bg-[#111114] px-4 py-2 text-[11px] text-[var(--muted)] sm:px-5">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                Describes what your current code actually does.
              </span>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-[#EF4444]/80" />
                  Error
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-[#F59E0B]/80" />
                  Warning
                </span>
                {data && (
                  <span className="rounded border border-[var(--line2)] bg-[#09090B] px-1.5 py-0.5 uppercase text-[var(--muted)]">
                    {data.source === "llm" ? "AI" : "AST"}
                  </span>
                )}
              </div>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
