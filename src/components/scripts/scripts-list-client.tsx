"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Camera,
  Copy,
  FileText,
  FolderPlus,
  Folder as FolderIcon,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useScripts } from "@/hooks/use-scripts";
import { MAX_SCRIPTS_PER_USER } from "@/lib/constants";
import {
  ScriptLimitError,
  type ScriptLimitPayload,
} from "./script-limit-dialog";

const ScriptLimitDialog = dynamic(
  () =>
    import("./script-limit-dialog").then((mod) => ({
      default: mod.ScriptLimitDialog,
    })),
  { ssr: false }
);
import { cn, formatDuration, formatRelativeDate } from "@/lib/utils";
import type { ScriptDTO } from "@/types";

export function ScriptsListClient() {
  const {
    scripts,
    folders,
    loading,
    syncStatus,
    createFolder,
    deleteFolder,
    updateScript,
    deleteScript,
    duplicateScript,
  } = useScripts();

  const [query, setQuery] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string>("all");
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ScriptDTO | null>(null);
  const [limitState, setLimitState] = useState<{
    payload: ScriptLimitPayload;
    pendingDuplicate: ScriptDTO;
  } | null>(null);
  const [replacingScript, setReplacingScript] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scripts.filter((s) => {
      if (favouritesOnly && !s.isFavourite) return false;
      if (selectedFolder === "unfiled" && s.folderId !== null) return false;
      if (selectedFolder !== "all" && selectedFolder !== "unfiled" && s.folderId !== selectedFolder) {
        return false;
      }
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q);
    });
  }, [scripts, query, selectedFolder, favouritesOnly]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      await createFolder(trimmed);
      setNewFolderName("");
      setFolderDialogOpen(false);
      toast.success(`Folder "${trimmed}" created.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create folder.");
    }
  };

  const handleToggleFav = async (script: ScriptDTO) => {
    try {
      await updateScript(script.id, { isFavourite: !script.isFavourite });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update favourite.");
    }
  };

  const handleDuplicate = async (script: ScriptDTO, replaceScriptId?: string) => {
    try {
      await duplicateScript(script, replaceScriptId);
      setLimitState(null);
      toast.success(
        replaceScriptId ? "Replaced old script and duplicated." : "Script duplicated."
      );
    } catch (err) {
      if (err instanceof ScriptLimitError) {
        setLimitState({ payload: err.payload, pendingDuplicate: script });
        toast.info("Script limit (10/10) reached. Choose which script to replace.");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not duplicate script.");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      await deleteScript(deleteTarget.id);
      toast.success("Script deleted.");
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete script.");
    }
  };

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Scripts</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge
              variant={scripts.length >= MAX_SCRIPTS_PER_USER ? "warning" : "secondary"}
              className="font-mono text-[11px]"
            >
              {scripts.length} / {MAX_SCRIPTS_PER_USER} saved
            </Badge>
            <span>
              Status: <span className="capitalize text-foreground">{syncStatus}</span>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setFolderDialogOpen(true)}>
            <FolderPlus className="h-4 w-4" />
            New Folder
          </Button>
          <Button size="sm" asChild>
            <Link href="/scripts/new">
              <Plus className="h-4 w-4" />
              New Script
            </Link>
          </Button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search scripts by title or content…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 pr-8"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Button
          variant={favouritesOnly ? "default" : "secondary"}
          size="sm"
          onClick={() => setFavouritesOnly((f) => !f)}
        >
          <Star className={cn("h-4 w-4", favouritesOnly && "fill-current")} />
          Favourites
        </Button>
      </div>

      {/* Folder Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setSelectedFolder("all")}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
            selectedFolder === "all"
              ? "border-accent bg-accent/15 text-foreground"
              : "border-border bg-surface text-muted-foreground hover:text-foreground"
          )}
        >
          All ({scripts.length})
        </button>
        <button
          type="button"
          onClick={() => setSelectedFolder("unfiled")}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
            selectedFolder === "unfiled"
              ? "border-accent bg-accent/15 text-foreground"
              : "border-border bg-surface text-muted-foreground hover:text-foreground"
          )}
        >
          Unfiled
        </button>
        {folders.map((folder) => (
          <div key={folder.id} className="inline-flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                selectedFolder === folder.id
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              )}
            >
              <FolderIcon className="h-3 w-3" />
              {folder.name}
            </button>
            {selectedFolder === folder.id && (
              <button
                type="button"
                title={`Delete folder ${folder.name}`}
                onClick={async () => {
                  try {
                    await deleteFolder(folder.id);
                    setSelectedFolder("all");
                    toast.success("Folder deleted. Scripts moved to Unfiled.");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete folder.");
                  }
                }}
                className="ml-1 rounded-full p-1 text-muted-foreground hover:bg-error/10 hover:text-error cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Scripts Grid */}
      {loading && scripts.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-xl border border-border bg-surface"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 py-14 text-center px-4">
          <FileText className="mx-auto h-9 w-9 text-muted-foreground" />
          <p className="mt-3 text-base font-medium">No matching scripts</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {query || favouritesOnly || selectedFolder !== "all"
              ? "Try clearing your filters or search query."
              : "Create your first teleprompter script to get started."}
          </p>
          <Button className="mt-5" size="sm" asChild>
            <Link href="/scripts/new">
              <Plus className="h-4 w-4" />
              Create New Script
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((script) => (
            <div
              key={script.id}
              className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-xl border border-border bg-surface p-4 sm:p-5 transition-colors hover:border-border-strong"
            >
              <div className="flex items-start justify-between gap-2">
                <Link href={`/scripts/${script.id}`} className="min-w-0 flex-1 group">
                  <h2 className="truncate text-base font-semibold text-foreground group-hover:text-accent transition-colors">
                    {script.title}
                  </h2>
                </Link>
                <button
                  type="button"
                  aria-label="Toggle favourite"
                  onClick={() => void handleToggleFav(script)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-surface-secondary hover:text-warning cursor-pointer"
                >
                  <Star
                    className={cn(
                      "h-4 w-4",
                      script.isFavourite && "fill-warning text-warning"
                    )}
                  />
                </button>
              </div>

              <Link href={`/scripts/${script.id}`} className="mt-2 flex-1">
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {script.content || "Empty script — click to start writing."}
                </p>
              </Link>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>{script.wordCount} words</span>
                <span>·</span>
                <span>{formatDuration(script.estimatedDuration)} read</span>
                <span>·</span>
                <span>{formatRelativeDate(script.updatedAt)}</span>
              </div>

              {script.folderId && folderNameMap.get(script.folderId) && (
                <div className="mt-2">
                  <Badge variant="secondary" className="text-[11px]">
                    <FolderIcon className="h-3 w-3" />
                    {folderNameMap.get(script.folderId)}
                  </Badge>
                </div>
              )}

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" asChild className="h-8 px-2.5 text-xs">
                    <Link href={`/scripts/${script.id}/prompt`}>
                      <Play className="h-3.5 w-3.5" />
                      Prompt
                    </Link>
                  </Button>
                  <Button size="sm" asChild className="h-8 px-2.5 text-xs">
                    <Link href={`/studio?scriptId=${script.id}`}>
                      <Camera className="h-3.5 w-3.5" />
                      Record
                    </Link>
                  </Button>
                </div>
                <div className="flex items-center gap-0.5">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    title="Duplicate script"
                    onClick={() => void handleDuplicate(script)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    title="Delete script"
                    className="hover:text-error"
                    onClick={() => setDeleteTarget(script)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Folder Dialog */}
      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Create Folder</DialogTitle>
            <DialogDescription>Group related scripts together cleanly.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateFolder} className="space-y-4">
            <Input
              placeholder="e.g. YouTube Tutorials"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              autoFocus
              required
            />
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFolderDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Create</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete script?</DialogTitle>
            <DialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo;. This action cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDeleteConfirm()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Top-10 Script Limit Confirmation Dialog */}
      <ScriptLimitDialog
        open={Boolean(limitState)}
        payload={limitState?.payload ?? null}
        newScriptTitle={
          limitState ? `${limitState.pendingDuplicate.title} (Copy)` : undefined
        }
        busy={replacingScript}
        onCancel={() => setLimitState(null)}
        onConfirm={async (deleteScriptId) => {
          if (!limitState) return;
          setReplacingScript(true);
          try {
            await handleDuplicate(limitState.pendingDuplicate, deleteScriptId);
          } finally {
            setReplacingScript(false);
          }
        }}
      />
    </div>
  );
}
