"use client";

import { useEffect } from "react";
import { Settings, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkspaceSettings } from "@/lib/trace-types";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (next: WorkspaceSettings) => void;
  customSessionCount: number;
  onResetSavedTraces: () => void;
}

const FONT_SIZES: Array<12 | 14 | 16> = [12, 14, 16];

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  customSessionCount,
  onResetSavedTraces,
}: SettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest?.(
          ".monaco-editor, input, textarea, [contenteditable='true']",
        )
      ) {
        return;
      }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--line2)] bg-[#111114] p-6 text-[#FAFAFA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-4 w-4 text-[#FF6A3D]" />
            <h2
              id="settings-modal-title"
              className="font-[family-name:var(--font-display)] text-base font-semibold"
            >
              Workspace Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--line)] text-[var(--muted)] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {/* Strict Redundancy Check Mode */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--line2)] bg-[#09090B] p-3">
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Strict Redundancy Check
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Show info-level code-hygiene checkpoints in the graph.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.strictRedundancy}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  strictRedundancy: e.target.checked,
                })
              }
              className="h-4 w-4 accent-[#FF6A3D]"
            />
          </label>

          {/* Auto-open Probe Drawer */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--line2)] bg-[#09090B] p-3">
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Auto-open Probe Drawer
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Automatically focus the top misconception node after tracing.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoOpenProbeDrawer}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  autoOpenProbeDrawer: e.target.checked,
                })
              }
              className="h-4 w-4 accent-[#FF6A3D]"
            />
          </label>

          {/* Editor Font Size */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line2)] bg-[#09090B] p-3">
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Editor Font Size
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                JetBrains Mono size inside Monaco Editor.
              </p>
            </div>
            <div className="flex items-center rounded-md border border-[var(--line2)] bg-[#111114] p-0.5">
              {FONT_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, editorFontSize: sz })
                  }
                  className={cn(
                    "min-h-[30px] rounded px-2.5 text-xs font-mono transition-colors",
                    settings.editorFontSize === sz
                      ? "bg-[#FF6A3D] font-semibold text-[#09090B]"
                      : "text-[var(--muted)] hover:text-[#FAFAFA]",
                  )}
                >
                  {sz}px
                </button>
              ))}
            </div>
          </div>

          {/* Reset Saved Traces */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/[0.06] p-3">
            <div>
              <p className="text-xs font-semibold text-[#FAFAFA]">
                Reset Saved Traces
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                Clears {customSessionCount} custom session
                {customSessionCount === 1 ? "" : "s"} from localStorage.
              </p>
            </div>
            <button
              type="button"
              disabled={customSessionCount === 0}
              onClick={onResetSavedTraces}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-[#EF4444]/50 bg-[#111114] px-3 text-xs font-medium text-[#EF4444] transition-colors hover:bg-[#EF4444]/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
