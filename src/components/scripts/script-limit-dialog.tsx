"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatRelativeDate } from "@/lib/utils";
import type { ScriptDTO } from "@/types";

export interface ScriptLimitPayload {
  limit: number;
  suggestedDelete: ScriptDTO;
  scripts: ScriptDTO[];
}

export class ScriptLimitError extends Error {
  public readonly payload: ScriptLimitPayload;

  constructor(message: string, payload: ScriptLimitPayload) {
    super(message);
    this.name = "ScriptLimitError";
    this.payload = payload;
  }
}

export function ScriptLimitDialog({
  open,
  payload,
  newScriptTitle,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  payload: ScriptLimitPayload | null;
  newScriptTitle?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (deleteScriptId: string) => Promise<void> | void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!payload) return null;

  const effectiveSelectedId =
    selectedId && payload.scripts.some((s) => s.id === selectedId)
      ? selectedId
      : payload.suggestedDelete.id;

  const selectedScript = payload.scripts.find((s) => s.id === effectiveSelectedId);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) {
          setSelectedId(null);
          onCancel();
        }
      }}
    >
      <DialogContent className="max-w-lg max-h-[90dvh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
            Script Limit Reached ({payload.limit} / {payload.limit})
          </DialogTitle>
          <DialogDescription>
            MongoDB keeps only your top <strong>{payload.limit} scripts</strong>. Before saving{" "}
            <strong>&ldquo;{newScriptTitle || "your new script"}&rdquo;</strong>, confirm which
            script should be deleted. The oldest script is selected by default.
          </DialogDescription>
        </DialogHeader>

        <div className="my-2 max-h-[45dvh] space-y-1.5 overflow-y-auto pr-1">
          {payload.scripts.map((script, idx) => {
            const isOldest = script.id === payload.suggestedDelete.id;
            const isSelected = script.id === effectiveSelectedId;
            return (
              <button
                key={script.id}
                type="button"
                onClick={() => setSelectedId(script.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer",
                  isSelected
                    ? "border-error/60 bg-error/10 text-foreground"
                    : "border-border bg-surface-secondary/40 text-foreground hover:border-border-strong"
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      #{idx + 1}
                    </span>
                    <p className="truncate text-sm font-medium">{script.title}</p>
                    {isOldest && (
                      <Badge variant="warning" className="shrink-0 text-[10px]">
                        Oldest
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {script.wordCount} words · Updated {formatRelativeDate(script.updatedAt)}
                  </p>
                </div>
                <span
                  className={cn(
                    "h-4 w-4 shrink-0 rounded-full border-2 transition-colors",
                    isSelected ? "border-error bg-error" : "border-muted-foreground/50"
                  )}
                />
              </button>
            );
          })}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setSelectedId(null);
              onCancel();
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="w-full sm:w-auto whitespace-normal h-auto min-h-10 py-2"
            disabled={busy || !selectedScript}
            onClick={() => {
              if (selectedScript) {
                void onConfirm(selectedScript.id);
                setSelectedId(null);
              }
            }}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">
              Delete Selected &amp; Save New
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
