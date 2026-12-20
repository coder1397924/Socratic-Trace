"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { GateCheck, GateCheckStatus, ViewState } from "@/lib/trace-types";

interface DryRunGateModalProps {
  open: boolean;
  onClose: () => void;
  traceId: string;
  checks: GateCheck[];
  gateState: ViewState;
  errorMessage?: string | null;
  onRetry?: () => void;
  onConfirmExecute: (hypothesis: string) => void;
}

const CHECK_ICON: Record<GateCheckStatus, typeof CheckCircle2> = {
  pass: CheckCircle2,
  warn: AlertTriangle,
  fail: XCircle,
};

const CHECK_COLOR: Record<GateCheckStatus, string> = {
  pass: "text-[#22C55E]",
  warn: "text-[#F59E0B]",
  fail: "text-[#EF4444]",
};

export function DryRunGateModal({
  open,
  onClose,
  traceId,
  checks,
  gateState,
  errorMessage,
  onRetry,
  onConfirmExecute,
}: DryRunGateModalProps) {
  const [hypothesis, setHypothesis] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(".monaco-editor, input, textarea, [contenteditable='true']")) return;
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasFail = checks.some((c) => c.status === "fail") || gateState === "error";
  const isLoading = gateState === "loading";
  const isEmpty = gateState === "empty" || checks.length === 0;
  const hypothesisInvalid = touched && hypothesis.trim().length > 0 && hypothesis.trim().length < 6;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (hasFail || isLoading || hypothesisInvalid) return;
    onConfirmExecute(hypothesis.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dry-run-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[560px] rounded-2xl border border-[var(--line2)] bg-[#111114] p-6 text-[#FAFAFA]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[var(--line2)] bg-[#09090B] px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF6A3D] shadow-[0_0_10px_#FF6A3D]" />
              Pre-Flight Gate
            </span>
            <h2
              id="dry-run-gate-title"
              className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-[#FAFAFA]"
            >
              Dry-Run Verification
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Dry-Run Gate"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Trace ID Read-only Pill */}
        <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--line)] bg-[#09090B] px-3 py-2 text-xs">
          <span className="text-[var(--muted)]">Target Trace ID</span>
          <span className="font-mono text-[#FAFAFA] tabular-nums">{traceId}</span>
        </div>

        {/* Checklist Body */}
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          {isLoading ? (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--line2)] bg-[#09090B] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#FAFAFA]">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF6A3D]" />
                <span>Validating AST anchors and sandbox budget...</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--line)]">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-[#FF6A3D]" />
              </div>
            </div>
          ) : isEmpty ? (
            <div className="rounded-xl border border-dashed border-[var(--line2)] bg-[#09090B] p-4 text-center text-xs text-[var(--muted)]">
              No pre-flight rules configured for this trace. You may proceed
              directly.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {checks.map((check) => {
                const Icon = CHECK_ICON[check.status];
                return (
                  <div
                    key={check.id}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border p-3 transition-colors",
                      check.status === "fail"
                        ? "border-[#EF4444]/50 bg-[#EF4444]/[0.06]"
                        : "border-[var(--line2)] bg-[#09090B]",
                    )}
                  >
                    <Icon
                      className={cn(
                        "mt-0.5 h-4 w-4 shrink-0",
                        CHECK_COLOR[check.status],
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#FAFAFA]">
                        {check.label}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                        {check.message}
                      </p>
                    </div>
                  </div>
                );
              })}

              {gateState === "error" && (errorMessage || !checks.some((c) => c.status === "fail")) && (
                <div className="flex items-start justify-between gap-3 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/[0.08] p-3">
                  <div className="flex items-start gap-3">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                    <div>
                      <p className="text-xs font-semibold text-[#FAFAFA]">
                        {errorMessage ? "Trace API Error" : "Sandbox Gate Blocked"}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {errorMessage ??
                          "Resolve failing pre-flight checks before dispatching a Socratic trace run."}
                      </p>
                    </div>
                  </div>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="shrink-0 rounded border border-[#EF4444]/40 bg-[#111114] px-2.5 py-1 text-[11px] font-medium text-[#FAFAFA] hover:bg-[#EF4444]/20"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Learner Hypothesis Input (Anti-Spoiler Diagnostic Prompt) */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="learner-hypothesis"
              className="text-xs font-medium text-[#FAFAFA]"
            >
              Diagnostic Hypothesis{" "}
              <span className="font-normal text-[var(--muted)]">(optional)</span>
            </label>
            <textarea
              id="learner-hypothesis"
              rows={2}
              value={hypothesis}
              disabled={isLoading}
              aria-invalid={hypothesisInvalid}
              onBlur={() => setTouched(true)}
              onChange={(e) => setHypothesis(e.target.value)}
              placeholder="What variable state or branch condition do you expect at the failing line?"
              className="st-input w-full resize-none rounded-lg px-3 py-2 text-xs leading-relaxed"
            />
            {hypothesisInvalid && (
              <p className="text-[11px] text-[#EF4444]">
                Enter at least 6 characters or leave blank to run with default
                Socratic probes.
              </p>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center rounded-md border border-[var(--line2)] bg-transparent px-3 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[#FAFAFA]/[0.06] hover:text-[#FAFAFA] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={hasFail || isLoading || hypothesisInvalid}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#FF6A3D] px-3.5 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A3D]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Validating...
                </>
              ) : hasFail ? (
                "Fix Issues to Proceed"
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Confirm &amp; Execute
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
