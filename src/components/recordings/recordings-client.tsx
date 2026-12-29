"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Camera, Download, Film, HardDrive, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import {
  clearAllLocalRecordings,
  deleteLocalRecording,
  getAllLocalRecordings,
  updateLocalRecordingMeta,
} from "@/lib/pwa/indexed-db";
import {
  formatBytes,
  formatDuration,
  formatRelativeDate,
  getExtensionForMimeType,
} from "@/lib/utils";
import type { LocalRecordingRecord } from "@/types";
import { downloadLocalVideoBlob } from "@/lib/recorder/mime-types";

const RecordingPreviewPanel = dynamic(
  () =>
    import("@/components/studio/recording-preview-panel").then((mod) => ({
      default: mod.RecordingPreviewPanel,
    })),
  { ssr: false }
);

function RecordingCard({
  rec,
  onOpen,
  onDownload,
  onDelete,
}: {
  rec: LocalRecordingRecord;
  onOpen: () => void;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Create thumbnail object URL inside useEffect so React 19 Strict Mode doesn't revoke a memoized URL
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !rec.thumbnailBlob) return;
    const url = URL.createObjectURL(rec.thumbnailBlob);
    el.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [rec.thumbnailBlob]);

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-border-strong">
      <button
        type="button"
        onClick={onOpen}
        className="relative flex aspect-video w-full items-center justify-center bg-[#09090B] group cursor-pointer"
      >
        {rec.thumbnailBlob ? (
          <img
            ref={imgRef}
            alt={rec.title}
            className="h-full w-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
          />
        ) : (
          <Film className="h-9 w-9 text-zinc-700" />
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-white shadow-lg">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </span>
        </div>
        <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white">
          {formatDuration(rec.duration)}
        </span>
      </button>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left cursor-pointer">
            <h2 className="truncate text-sm font-semibold hover:text-accent transition-colors">
              {rec.title}
            </h2>
          </button>
          <Badge variant="secondary" className="shrink-0 text-[10px]">
            <HardDrive className="h-3 w-3" />
            Local
          </Badge>
        </div>

        <p className="mt-1 text-xs text-muted-foreground">
          {formatBytes(rec.fileSize || rec.blob?.size || 0)} ·{" "}
          {getExtensionForMimeType(rec.mimeType).toUpperCase()} ·{" "}
          {formatRelativeDate(rec.createdAt)}
        </p>

        <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
          <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" onClick={onOpen}>
            <Play className="h-3.5 w-3.5" />
            Preview
          </Button>
          <div className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              title="Download video"
              onClick={onDownload}
            >
              <Download className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="hover:text-error"
              title="Delete recording"
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RecordingsClient() {
  const searchParams = useSearchParams();
  const initialId = searchParams.get("id");
  const [recordings, setRecordings] = useState<LocalRecordingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<LocalRecordingRecord | null>(null);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  const loadRecordings = useCallback(async () => {
    try {
      const list = await getAllLocalRecordings();
      setRecordings(list);
      if (initialId) {
        const match = list.find((r) => r.id === initialId);
        if (match) setSelected(match);
      }
    } finally {
      setLoading(false);
    }
  }, [initialId]);

  useEffect(() => {
    void loadRecordings();
  }, [loadRecordings]);

  const totalBytes = recordings.reduce((sum, r) => sum + (r.fileSize || r.blob?.size || 0), 0);

  const handleDownload = (rec: LocalRecordingRecord) => {
    downloadLocalVideoBlob(rec.blob, rec.title, rec.mimeType);
    toast.success("Saved to your device downloads.");
  };

  const handleDelete = async (id: string) => {
    await deleteLocalRecording(id);
    setRecordings((prev) => prev.filter((r) => r.id !== id));
    toast.success("Recording deleted.");
  };

  const handleClearAll = async () => {
    await clearAllLocalRecordings();
    setRecordings([]);
    setClearDialogOpen(false);
    toast.success("All local recordings deleted.");
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Recordings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {recordings.length} local take{recordings.length === 1 ? "" : "s"} ·{" "}
            {formatBytes(totalBytes)} stored in this browser
          </p>
        </div>
        <div className="flex items-center gap-2">
          {recordings.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="text-error hover:bg-error/10 hover:text-error"
              onClick={() => setClearDialogOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Clear Local
            </Button>
          )}
          <Button size="sm" asChild>
            <Link href="/studio">
              <Camera className="h-4 w-4" />
              New Recording
            </Link>
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : recordings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 py-14 text-center px-4">
          <Film className="mx-auto h-9 w-9 text-muted-foreground" />
          <p className="mt-3 text-base font-medium">No recordings on this device yet</p>
          <p className="mt-1 text-sm text-muted-foreground max-w-sm mx-auto">
            Videos recorded in PromptFlow stay privately stored on your phone or computer so you
            can preview, rename, and download them anytime.
          </p>
          <Button className="mt-5" size="sm" asChild>
            <Link href="/studio">
              <Camera className="h-4 w-4" />
              Open Recording Studio
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recordings.map((rec) => (
            <RecordingCard
              key={rec.id}
              rec={rec}
              onOpen={() => setSelected(rec)}
              onDownload={() => handleDownload(rec)}
              onDelete={() => void handleDelete(rec.id)}
            />
          ))}
        </div>
      )}

      {selected && (
        <RecordingPreviewPanel
          recording={selected}
          onClose={() => setSelected(null)}
          onRename={async (id, newTitle) => {
            await updateLocalRecordingMeta(id, { title: newTitle });
            setRecordings((prev) =>
              prev.map((r) => (r.id === id ? { ...r, title: newTitle } : r))
            );
            setSelected((prev) => (prev ? { ...prev, title: newTitle } : null));
          }}
          onDelete={handleDelete}
        />
      )}

      <Dialog open={clearDialogOpen} onOpenChange={setClearDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear all local recordings?</DialogTitle>
            <DialogDescription>
              This removes all {recordings.length} video files stored in this browser (
              {formatBytes(totalBytes)}). Make sure you&apos;ve downloaded anything you want to
              keep.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setClearDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleClearAll()}>
              Delete All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
