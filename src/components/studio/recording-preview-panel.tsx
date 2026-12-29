"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Pause, Play, RotateCcw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatBytes, formatDuration, getExtensionForMimeType } from "@/lib/utils";
import type { LocalRecordingRecord } from "@/types";

export function downloadLocalVideoBlob(blob: Blob, title: string, mimeType: string) {
  // Always create a fresh object URL per download click so React Strict Mode or prior cleanups
  // can never revoke it before Chrome/Safari finishes reading the local file.
  const url = URL.createObjectURL(blob);
  const ext = getExtensionForMimeType(mimeType);
  const safeName = (title.trim() || "promptflow-take")
    .replace(/[^a-zA-Z0-9-_ ]/g, "")
    .trim()
    .replace(/\s+/g, "-");

  const a = document.createElement("a");
  a.style.display = "none";
  a.href = url;
  a.download = `${safeName || "promptflow-take"}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  // Keep blob URL alive long enough for large videos to finish writing to disk
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function RecordingPreviewPanel({
  recording,
  onClose,
  onRename,
  onDelete,
}: {
  recording: LocalRecordingRecord;
  onClose: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [title, setTitle] = useState(recording.title);
  const [isPlaying, setIsPlaying] = useState(false);
  const [savingTitle, setSavingTitle] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Assign a fresh object URL directly on the video element inside useEffect.
  // Safe under React 19 Strict Mode double-mount/unmount and avoids synchronous setState.
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !recording.blob) return;

    const url = URL.createObjectURL(recording.blob);
    videoEl.src = url;
    videoEl.load();

    return () => {
      videoEl.pause();
      videoEl.removeAttribute("src");
      videoEl.load();
      URL.revokeObjectURL(url);
    };
  }, [recording.blob]);

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setPlaybackError(null);
      try {
        await el.play();
      } catch {
        setPlaybackError(
          "This browser cannot preview this recording inline. Use Download to play it natively."
        );
      }
    } else {
      el.pause();
    }
  };

  const handleReplay = async () => {
    const el = videoRef.current;
    if (!el) return;
    setPlaybackError(null);
    el.currentTime = 0;
    try {
      await el.play();
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!recording.blob || recording.blob.size === 0) {
      toast.error("Recording file is empty or unavailable.");
      return;
    }
    downloadLocalVideoBlob(recording.blob, title || recording.title, recording.mimeType);
    toast.success("Saved to your device downloads.");
  };

  const handleSaveRename = async () => {
    const trimmed = title.trim();
    if (!trimmed || trimmed === recording.title) return;
    setSavingTitle(true);
    try {
      await onRename(recording.id, trimmed);
      toast.success("Recording renamed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not rename recording.");
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface text-foreground shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="truncate text-base font-semibold text-foreground">Review Take</h2>
            <Badge variant="secondary" className="shrink-0">
              {getExtensionForMimeType(recording.mimeType).toUpperCase()}
            </Badge>
            <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
              Local Only
            </Badge>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-secondary hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Local Video Player */}
          <div className="relative overflow-hidden rounded-xl border border-border bg-black">
            <video
              ref={videoRef}
              controls
              playsInline
              preload="auto"
              onPlay={() => {
                setIsPlaying(true);
                setPlaybackError(null);
              }}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={() =>
                setPlaybackError(
                  "Inline preview isn't supported for this format in your browser. Download the file to play it locally."
                )
              }
              className="max-h-[55vh] w-full object-contain bg-black"
            />
            {playbackError && (
              <div className="border-t border-warning/40 bg-amber-950/90 px-4 py-2.5 text-xs text-amber-100">
                {playbackError}
              </div>
            )}
          </div>

          {/* Metadata & Rename */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => void handleSaveRename()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSaveRename();
                }}
                aria-label="Recording title"
              />
              {savingTitle && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono shrink-0">
              <span>{formatDuration(recording.duration)}</span>
              <span>·</span>
              <span>{formatBytes(recording.fileSize || recording.blob.size)}</span>
              <span>·</span>
              <span>Saved on device</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
              <Button variant="secondary" size="sm" onClick={() => void handleTogglePlay()}>
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {isPlaying ? "Pause" : "Play"}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void handleReplay()}>
                <RotateCcw className="h-4 w-4" />
                Replay
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-error hover:bg-error/10 hover:text-error"
                onClick={async () => {
                  await onDelete(recording.id);
                  onClose();
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </Button>
            </div>

            <Button size="sm" onClick={handleDownload} className="w-full sm:w-auto">
              <Download className="h-4 w-4" />
              Download to Device
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
