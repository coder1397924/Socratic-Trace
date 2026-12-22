"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Lock,
  Send,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProbeThreadTurn } from "@/lib/trace-types";

interface ProbeThreadProps {
  thread: ProbeThreadTurn[];
  isEvaluating: boolean;
  errorMessage?: string | null;
  line: number;
  submitLabel?: string;
  onSubmitAnswer: (answer: string) => Promise<boolean | void>;
  onGoToEditor: (line: number) => void;
}

const VERDICT_BADGE = {
  correct: {
    label: "CORRECT — Ready to Fix",
    className: "border-[#22C55E]/40 bg-[#22C55E]/14 text-[#22C55E]",
    cardBorder: "border-[#22C55E]/40",
  },
  partial: {
    label: "NEEDS ANOTHER LOOK",
    className: "border-[#F59E0B]/40 bg-[#F59E0B]/14 text-[#F59E0B]",
    cardBorder: "border-[#F59E0B]/35",
  },
  incorrect: {
    label: "NOT QUITE",
    className: "border-[#EF4444]/40 bg-[#EF4444]/14 text-[#EF4444]",
    cardBorder: "border-[#EF4444]/35",
  },
} as const;

export function ProbeThread({
  thread,
  isEvaluating,
  errorMessage,
  line,
  submitLabel = "Submit Thought",
  onSubmitAnswer,
  onGoToEditor,
}: ProbeThreadProps) {
  const [draft, setDraft] = useState("");

  const lastTurn = thread[thread.length - 1];
  const isResolved = lastTurn?.evaluation.verdict === "correct";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isEvaluating) return;
    setDraft("");
    await onSubmitAnswer(trimmed);
  };

  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {thread.map((turn, idx) => {
        const badge = VERDICT_BADGE[turn.evaluation.verdict];
        return (
          <div key={turn.id} className="flex flex-col gap-2">
            {/* User's saved hypothesis */}
            <div className="flex items-start gap-2 rounded-lg border border-[var(--line2)] bg-[#09090B] px-3 py-2 text-xs">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF6A3D]" />
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-medium text-[var(--muted)]">
                  {idx === 0 ? "Your hypothesis: " : "Your reply: "}
                </span>
                <span className="text-[#FAFAFA]">{turn.userAnswer}</span>
              </div>
            </div>

            {/* Color-coded tutor reply card */}
            <div
              className={cn(
                "flex flex-col gap-2 rounded-lg border bg-[#111114] p-3 text-xs",
                badge.cardBorder,
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    badge.className,
                  )}
                >
                  {turn.evaluation.verdict === "correct" ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {badge.label}
                </span>

                {turn.evaluation.verdict === "correct" && (
                  <button
                    type="button"
                    onClick={() => onGoToEditor(line)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-[#22C55E] px-2.5 text-[11px] font-semibold text-[#09090B] transition-opacity hover:opacity-90"
                  >
                    Go to Editor &amp; Fix
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <p className="leading-relaxed text-[#FAFAFA]">
                {turn.evaluation.feedback}
              </p>

              {turn.evaluation.fix_hint && (
                <p className="rounded-md border border-[#22C55E]/25 bg-[#09090B] px-2.5 py-1.5 text-[11px] text-[#22C55E]">
                  {turn.evaluation.fix_hint}
                </p>
              )}

              {turn.evaluation.follow_up_question && (
                <div className="rounded-md border border-[#FF6A3D]/30 bg-[#09090B] px-2.5 py-2 text-[11px] leading-relaxed text-[#FAFAFA]">
                  <span className="font-semibold text-[#FF6A3D]">
                    Follow-up:{" "}
                  </span>
                  {turn.evaluation.follow_up_question}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {errorMessage && (
        <p className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-2.5 py-1.5 text-[11px] text-[#EF4444]">
          {errorMessage}
        </p>
      )}

      {!isResolved && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            disabled={isEvaluating}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") e.stopPropagation();
            }}
            placeholder={
              thread.length === 0
                ? "Type your hypothesis before checking..."
                : "Reply to the follow-up question..."
            }
            className="st-input min-h-[36px] sm:min-h-0 sm:h-8 flex-1 rounded-md px-3 text-xs"
          />
          <button
            type="submit"
            disabled={isEvaluating || draft.trim().length === 0}
            className="inline-flex min-h-[36px] sm:min-h-0 sm:h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#FF6A3D] px-3 text-xs font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D]"
          >
            {isEvaluating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Evaluating...
              </>
            ) : (
              <>
                <Send className="h-3 w-3" />
                {thread.length === 0 ? submitLabel : "Send Reply"}
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
