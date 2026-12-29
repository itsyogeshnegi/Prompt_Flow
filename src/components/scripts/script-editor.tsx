"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bold,
  Camera,
  Check,
  CloudOff,
  Copy,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Play,
  Quote,
  Redo2,
  RotateCcw,
  Star,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  deleteLocalDraft,
  deleteLocalScript,
  getLocalDraft,
  getLocalScript,
  putLocalScript,
  saveLocalDraft,
} from "@/lib/pwa/indexed-db";
import { saveScriptLocallyForSync } from "@/lib/pwa/offline-sync";
import type { ScriptLimitPayload } from "./script-limit-dialog";

const ScriptLimitDialog = dynamic(
  () =>
    import("./script-limit-dialog").then((mod) => ({
      default: mod.ScriptLimitDialog,
    })),
  { ssr: false }
);
import {
  cn,
  countCharacters,
  countWords,
  estimateDurationSeconds,
  formatDuration,
  stripHtmlToText,
} from "@/lib/utils";
import { useOnlineStatus } from "@/hooks/use-online-status";
import type { FolderDTO, ScriptDTO } from "@/types";

interface Snapshot {
  title: string;
  content: string;
}

export function ScriptEditor({ scriptId }: { scriptId?: string }) {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const draftKey = scriptId ? `draft_${scriptId}` : "draft_new";

  const [currentId, setCurrentId] = useState<string | undefined>(scriptId);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [richMode, setRichMode] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [isFavourite, setIsFavourite] = useState(false);
  const [folders, setFolders] = useState<FolderDTO[]>([]);
  const [loading, setLoading] = useState(Boolean(scriptId));
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "offline" | "error" | "limit"
  >("idle");
  const [limitPrompt, setLimitPrompt] = useState<{
    payload: ScriptLimitPayload;
    mode: "save" | "duplicate";
    pendingTitle: string;
  } | null>(null);
  const [replacingScript, setReplacingScript] = useState(false);
  const limitPausedRef = useRef(false);
  const [recoverableDraft, setRecoverableDraft] = useState<{
    title: string;
    content: string;
    folderId: string | null;
    updatedAt: string;
  } | null>(null);

  // Undo / Redo stacks
  const [history, setHistory] = useState<Snapshot[]>([{ title: "", content: "" }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const skipHistoryRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const richRef = useRef<HTMLDivElement | null>(null);
  const hydratedRef = useRef(false);

  const wordCount = useMemo(() => countWords(content), [content]);
  const charCount = useMemo(() => countCharacters(content), [content]);
  const estimatedSeconds = useMemo(() => estimateDurationSeconds(wordCount), [wordCount]);

  // Load folders and script / draft
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        fetch("/api/folders")
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            if (!cancelled && json?.success && Array.isArray(json.data?.folders)) {
              setFolders(json.data.folders);
            }
          })
          .catch(() => {});

        const existingDraft = await getLocalDraft(draftKey).catch(() => undefined);

        if (scriptId) {
          let loadedScript: ScriptDTO | undefined;
          const localScript = await getLocalScript(scriptId).catch(() => undefined);

          if (navigator.onLine) {
            try {
              const res = await fetch(`/api/scripts/${scriptId}`, { cache: "no-store" });
              if (res.ok) {
                const json = await res.json();
                if (json?.success && json.data?.script) {
                  loadedScript = json.data.script as ScriptDTO;
                }
              }
            } catch {
              // Fallback to local IndexedDB copy
            }
          }

          const finalScript = loadedScript ?? localScript;
          if (!cancelled && finalScript) {
            setTitle(finalScript.title);
            setContent(finalScript.content);
            setFolderId(finalScript.folderId);
            setIsFavourite(finalScript.isFavourite);
            setHistory([{ title: finalScript.title, content: finalScript.content }]);
            setHistoryIndex(0);
            if (
              existingDraft &&
              new Date(existingDraft.updatedAt).getTime() >
                new Date(finalScript.updatedAt).getTime() + 2000 &&
              (existingDraft.content !== finalScript.content ||
                existingDraft.title !== finalScript.title)
            ) {
              setRecoverableDraft(existingDraft);
            }
          }
        } else if (existingDraft && (existingDraft.title || existingDraft.content)) {
          if (!cancelled) {
            setRecoverableDraft(existingDraft);
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          hydratedRef.current = true;
        }
      }
    };

    void loadData();
    return () => {
      cancelled = true;
    };
  }, [scriptId, draftKey]);

  // Keep rich contenteditable synchronized when toggling into rich mode
  useEffect(() => {
    if (richMode && richRef.current) {
      const html = content
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</p>`)
        .join("");
      richRef.current.innerHTML = html;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [richMode]);

  const pushHistory = useCallback((nextTitle: string, nextContent: string) => {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      return;
    }
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const last = sliced[sliced.length - 1];
      if (last && last.title === nextTitle && last.content === nextContent) return prev;
      const updated = [...sliced.slice(-49), { title: nextTitle, content: nextContent }];
      setHistoryIndex(updated.length - 1);
      return updated;
    });
  }, [historyIndex]);

  const persistToServer = useCallback(
    async (
      payload: {
        title: string;
        content: string;
        folderId: string | null;
        isFavourite: boolean;
      },
      options?: { replaceScriptId?: string; isManual?: boolean }
    ) => {
      const safeTitle = payload.title.trim() || "Untitled Script";
      // Always save local draft immediately
      await saveLocalDraft({
        key: draftKey,
        title: safeTitle,
        content: payload.content,
        folderId: payload.folderId,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});

      const persistOffline = async () => {
        const savedLocal = await saveScriptLocallyForSync({
          id: currentId,
          title: safeTitle,
          content: payload.content,
          folderId: payload.folderId,
          isFavourite: payload.isFavourite,
          isNewLocal: !currentId || currentId.startsWith("script_"),
        });
        if (!currentId) {
          setCurrentId(savedLocal.id);
          window.history.replaceState(null, "", `/scripts/${savedLocal.id}`);
        }
        setSaveState("offline");
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await persistOffline();
        return;
      }

      if (!currentId && limitPausedRef.current && !options?.replaceScriptId && !options?.isManual) {
        return;
      }

      // If this script was created offline earlier, let the offline sync queue handle creating it
      if (currentId && currentId.startsWith("script_")) {
        await persistOffline();
        return;
      }

      setSaveState("saving");
      try {
        if (!currentId) {
          if (!payload.title.trim() && !payload.content.trim()) {
            setSaveState("idle");
            return;
          }
          const res = await fetch("/api/scripts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: safeTitle,
              content: payload.content,
              folderId: payload.folderId,
              isFavourite: payload.isFavourite,
              replaceScriptId: options?.replaceScriptId,
            }),
          });
          const json = await res.json();
          if (res.status === 409 && json?.code === "SCRIPT_LIMIT_REACHED" && json?.data) {
            limitPausedRef.current = true;
            setSaveState("limit");
            setLimitPrompt({
              payload: json.data as ScriptLimitPayload,
              mode: "save",
              pendingTitle: safeTitle,
            });
            toast.info("10-script limit reached. Confirm which script to remove.");
            return;
          }
          if (!res.ok || !json?.success) {
            setSaveState("error");
            return;
          }
          limitPausedRef.current = false;
          const deletedId = json.data.deletedScriptId as string | null | undefined;
          if (deletedId) {
            await deleteLocalScript(deletedId).catch(() => {});
          }
          const created = json.data.script as ScriptDTO;
          setCurrentId(created.id);
          await putLocalScript(created, "synced").catch(() => {});
          await deleteLocalDraft(draftKey).catch(() => {});
          window.history.replaceState(null, "", `/scripts/${created.id}`);
          setSaveState("saved");
          if (json.data.deletedScriptTitle) {
            toast.success(`Removed "${json.data.deletedScriptTitle}" and saved your new script.`);
          }
          return;
        }

        const res = await fetch(`/api/scripts/${currentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: safeTitle,
            content: payload.content,
            folderId: payload.folderId,
            isFavourite: payload.isFavourite,
          }),
        });
        if (!res.ok) {
          setSaveState("error");
          return;
        }
        const json = await res.json().catch(() => null);
        if (json?.success && json.data?.script) {
          await putLocalScript(json.data.script as ScriptDTO, "synced").catch(() => {});
        }
        await deleteLocalDraft(draftKey).catch(() => {});
        setSaveState("saved");
      } catch {
        await persistOffline();
      }
    },
    [currentId, draftKey]
  );

  // Debounced autosave
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (!title && !content && !currentId) return;

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistToServer({ title, content, folderId, isFavourite });
    }, 900);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [title, content, folderId, isFavourite, currentId, persistToServer]);

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const prevIdx = historyIndex - 1;
    const snap = history[prevIdx];
    skipHistoryRef.current = true;
    setHistoryIndex(prevIdx);
    setTitle(snap.title);
    setContent(snap.content);
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snap = history[nextIdx];
    skipHistoryRef.current = true;
    setHistoryIndex(nextIdx);
    setTitle(snap.title);
    setContent(snap.content);
  }, [history, historyIndex]);

  // Keyboard shortcuts for Undo / Redo / Save
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persistToServer({ title, content, folderId, isFavourite });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [title, content, folderId, isFavourite, persistToServer]);

  const execFormat = (command: string, value?: string) => {
    if (!richMode || !richRef.current) return;
    richRef.current.focus();
    document.execCommand(command, false, value);
    const nextPlain = stripHtmlToText(richRef.current.innerHTML);
    setContent(nextPlain);
    pushHistory(title, nextPlain);
  };

  const handleDuplicate = async (replaceScriptId?: string) => {
    const dupTitle = `${title.trim() || "Untitled Script"} (Copy)`;
    try {
      const res = await fetch("/api/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: dupTitle,
          content,
          folderId,
          isFavourite: false,
          replaceScriptId,
        }),
      });
      const json = await res.json();
      if (res.status === 409 && json?.code === "SCRIPT_LIMIT_REACHED" && json?.data) {
        setLimitPrompt({
          payload: json.data as ScriptLimitPayload,
          mode: "duplicate",
          pendingTitle: dupTitle,
        });
        toast.info("10-script limit reached. Confirm which script to remove.");
        return;
      }
      if (!res.ok || !json?.success) throw new Error(json?.error || "Failed to duplicate.");
      if (json.data.deletedScriptId) {
        await deleteLocalScript(json.data.deletedScriptId).catch(() => {});
      }
      setLimitPrompt(null);
      toast.success(
        json.data.deletedScriptTitle
          ? `Removed "${json.data.deletedScriptTitle}" and duplicated script.`
          : "Script duplicated."
      );
      router.push(`/scripts/${json.data.script.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not duplicate script.");
    }
  };

  const handleDelete = async () => {
    if (!currentId) {
      router.push("/scripts");
      return;
    }
    try {
      const res = await fetch(`/api/scripts/${currentId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete script.");
      await deleteLocalDraft(draftKey).catch(() => {});
      toast.success("Script deleted.");
      router.push("/scripts");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete script.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col px-4 py-5 sm:px-6 sm:py-7">
      {/* Top Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/scripts">
              <ArrowLeft className="h-4 w-4" />
              Scripts
            </Link>
          </Button>
          {saveState === "saving" && (
            <Badge variant="secondary">
              <Loader2 className="h-3 w-3 animate-spin" />
              Saving…
            </Badge>
          )}
          {saveState === "saved" && (
            <Badge variant="success">
              <Check className="h-3 w-3" />
              Saved
            </Badge>
          )}
          {(saveState === "offline" || !isOnline) && (
            <Badge variant="warning">
              <CloudOff className="h-3 w-3" />
              Saved locally
            </Badge>
          )}
          {saveState === "limit" && (
            <Badge variant="warning">Limit 10/10 — draft local</Badge>
          )}
          {saveState === "error" && <Badge variant="error">Save failed</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            title="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            title="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setIsFavourite((f) => !f)}
            title="Toggle favourite"
          >
            <Star className={cn("h-4 w-4", isFavourite && "fill-warning text-warning")} />
          </Button>
          {currentId && (
            <>
              <Button variant="ghost" size="icon-sm" onClick={() => void handleDuplicate()} title="Duplicate">
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="hover:text-error"
                onClick={() => void handleDelete()}
                title="Delete script"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
              <div className="flex w-full items-center gap-2 pt-1 sm:w-auto sm:pt-0">
                <Button variant="secondary" size="sm" asChild className="flex-1 sm:flex-none">
                  <Link href={`/scripts/${currentId}/prompt`}>
                    <Play className="h-3.5 w-3.5" />
                    Teleprompter
                  </Link>
                </Button>
                <Button size="sm" asChild className="flex-1 sm:flex-none">
                  <Link href={`/studio?scriptId=${currentId}`}>
                    <Camera className="h-3.5 w-3.5" />
                    Record
                  </Link>
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Draft Recovery Banner */}
      {recoverableDraft && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-foreground">
            <strong>Unsaved local draft found</strong> — recover your previous edits?
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setTitle(recoverableDraft.title);
                setContent(recoverableDraft.content);
                setFolderId(recoverableDraft.folderId);
                setRecoverableDraft(null);
                toast.success("Local draft restored.");
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Draft
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRecoverableDraft(null);
                void deleteLocalDraft(draftKey);
              }}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Editor Surface */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-surface p-4 sm:p-8">
        <Input
          value={title}
          onChange={(e) => {
            const val = e.target.value;
            setTitle(val);
            pushHistory(val, content);
          }}
          placeholder="Untitled script…"
          className="h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold tracking-tight placeholder:text-muted-foreground focus-visible:ring-0 sm:text-3xl"
        />

        {/* Metadata & Formatting Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-border py-2.5">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Select
              value={folderId ?? ""}
              onChange={(e) => setFolderId(e.target.value || null)}
              className="h-9 flex-1 sm:h-8 sm:w-44 sm:flex-none text-sm sm:text-xs"
            >
              <option value="">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <button
              type="button"
              onClick={() => setRichMode((m) => !m)}
              className={cn(
                "shrink-0 rounded-md border px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs font-medium transition-colors cursor-pointer",
                richMode
                  ? "border-accent/50 bg-accent/15 text-foreground"
                  : "border-border bg-surface-secondary text-muted-foreground hover:text-foreground"
              )}
            >
              {richMode ? "Rich Text" : "Plain Text"}
            </button>
          </div>

          {richMode && (
            <div className="flex items-center gap-0.5">
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("bold")} title="Bold">
                <Bold className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("italic")} title="Italic">
                <Italic className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("underline")} title="Underline">
                <Underline className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("formatBlock", "h2")} title="Heading">
                <Heading2 className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("insertUnorderedList")} title="Bullet List">
                <List className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("insertOrderedList")} title="Numbered List">
                <ListOrdered className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => execFormat("formatBlock", "blockquote")} title="Quote">
                <Quote className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>

        {/* Writing Canvas */}
        <div className="mt-5">
          {richMode ? (
            <div
              ref={richRef}
              contentEditable
              suppressContentEditableWarning
              data-placeholder="Start writing or paste your script here…"
              onInput={(e) => {
                const nextPlain = stripHtmlToText(e.currentTarget.innerHTML);
                setContent(nextPlain);
                pushHistory(title, nextPlain);
              }}
              className="script-rich-editor min-h-[420px] w-full text-base leading-relaxed text-foreground focus:outline-none"
            />
          ) : (
            <textarea
              value={content}
              onChange={(e) => {
                const val = e.target.value;
                setContent(val);
                pushHistory(title, val);
              }}
              placeholder="Start writing or paste your script here… Separate paragraphs with a blank line for effortless pacing on the teleprompter."
              className="min-h-[420px] w-full resize-y bg-transparent text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          )}
        </div>

        {/* Footer Metrics */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-4 font-mono">
            <span>{wordCount.toLocaleString()} words</span>
            <span>{charCount.toLocaleString()} chars</span>
            <span>~{formatDuration(estimatedSeconds)} speaking time (135 WPM)</span>
          </div>
          {!currentId && (
            <Button
              size="sm"
              onClick={() =>
                void persistToServer(
                  { title, content, folderId, isFavourite },
                  { isManual: true }
                )
              }
            >
              Save Script
            </Button>
          )}
        </div>
      </div>

      {/* Top-10 Script Limit Confirmation Dialog */}
      <ScriptLimitDialog
        open={Boolean(limitPrompt)}
        payload={limitPrompt?.payload ?? null}
        newScriptTitle={limitPrompt?.pendingTitle}
        busy={replacingScript}
        onCancel={() => {
          setLimitPrompt(null);
        }}
        onConfirm={async (deleteScriptId) => {
          if (!limitPrompt) return;
          setReplacingScript(true);
          try {
            if (limitPrompt.mode === "duplicate") {
              await handleDuplicate(deleteScriptId);
            } else {
              await persistToServer(
                { title, content, folderId, isFavourite },
                { replaceScriptId: deleteScriptId, isManual: true }
              );
              setLimitPrompt(null);
            }
          } finally {
            setReplacingScript(false);
          }
        }}
      />
    </div>
  );
}
