"use client";

import { useCallback, useEffect, useState } from "react";
import {
  deleteLocalScript,
  getAllLocalScripts,
  putLocalScript,
  putManyLocalScripts,
} from "@/lib/pwa/indexed-db";
import {
  flushOfflineSyncQueue,
  queueCoalescedScriptAction,
  subscribeOfflineSync,
} from "@/lib/pwa/offline-sync";
import { countWords, estimateDurationSeconds, generateLocalId } from "@/lib/utils";
import { ScriptLimitError, type ScriptLimitPayload } from "@/components/scripts/script-limit-dialog";
import type { FolderDTO, ScriptDTO, SyncStatus } from "@/types";
import { useOnlineStatus } from "./use-online-status";

export function useScripts() {
  const isOnline = useOnlineStatus();
  const [scripts, setScripts] = useState<ScriptDTO[]>([]);
  const [folders, setFolders] = useState<FolderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [error, setError] = useState<string | null>(null);

  const flushSyncQueue = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncStatus("offline");
      return;
    }
    const { failedCount } = await flushOfflineSyncQueue();
    setSyncStatus(failedCount > 0 ? "error" : "synced");
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    // Always hydrate from IndexedDB first for instant offline-first UX
    try {
      const cached = await getAllLocalScripts();
      if (cached.length > 0) {
        setScripts(cached);
      }
    } catch {
      // Ignore IndexedDB read errors
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncStatus("offline");
      setLoading(false);
      return;
    }

    try {
      await flushSyncQueue();

      const [scriptsRes, foldersRes] = await Promise.all([
        fetch("/api/scripts", { cache: "no-store" }),
        fetch("/api/folders", { cache: "no-store" }),
      ]);

      if (scriptsRes.ok) {
        const json = await scriptsRes.json();
        if (json?.success && Array.isArray(json.data?.scripts)) {
          const remoteScripts: ScriptDTO[] = json.data.scripts.map((s: ScriptDTO) => ({
            ...s,
            syncStatus: "synced",
          }));
          // Preserve any local-only scripts still queued for sync
          const localAll = await getAllLocalScripts();
          const localPending = localAll.filter((s) => s.localOnly || s.syncStatus === "pending");
          const mergedMap = new Map<string, ScriptDTO>();
          for (const s of remoteScripts) mergedMap.set(s.id, s);
          for (const p of localPending) {
            const serverMatch = mergedMap.get(p.id);
            if (!serverMatch || new Date(p.updatedAt).getTime() > new Date(serverMatch.updatedAt).getTime()) {
              mergedMap.set(p.id, p);
            }
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          setScripts(merged);
          await putManyLocalScripts(merged);
          setSyncStatus(localPending.length > 0 ? "pending" : "synced");
        }
      } else {
        const json = await scriptsRes.json().catch(() => null);
        if (scriptsRes.status !== 401) {
          setError(json?.error || "Could not sync scripts with the server.");
        }
      }

      if (foldersRes.ok) {
        const fJson = await foldersRes.json();
        if (fJson?.success && Array.isArray(fJson.data?.folders)) {
          setFolders(fJson.data.folders);
        }
      }
    } catch {
      setSyncStatus("offline");
    } finally {
      setLoading(false);
    }
  }, [flushSyncQueue]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (isOnline) {
        void refresh();
      } else {
        setSyncStatus("offline");
      }
    }, 0);
    return () => clearTimeout(t);
  }, [isOnline, refresh]);

  // Reload script list whenever global OfflineSyncProvider finishes syncing
  useEffect(() => {
    return subscribeOfflineSync((event) => {
      if (event.type === "synced" && event.syncedCount > 0) {
        void refresh();
      } else if (event.type === "pending" && event.count > 0) {
        setSyncStatus(navigator.onLine ? "pending" : "offline");
      }
    });
  }, [refresh]);

  const createScript = useCallback(
    async (input: {
      title: string;
      content?: string;
      richContent?: string;
      folderId?: string | null;
      isFavourite?: boolean;
      replaceScriptId?: string;
    }): Promise<ScriptDTO> => {
      const content = input.content ?? "";
      const wordCount = countWords(content);
      const now = new Date().toISOString();

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const localScript: ScriptDTO = {
          id: generateLocalId("script"),
          title: input.title,
          content,
          richContent: input.richContent,
          folderId: input.folderId ?? null,
          isFavourite: Boolean(input.isFavourite),
          wordCount,
          estimatedDuration: estimateDurationSeconds(wordCount),
          createdAt: now,
          updatedAt: now,
          syncStatus: "pending",
          localOnly: true,
        };
        await putLocalScript(localScript, "pending");
        await queueCoalescedScriptAction({
          action: "create",
          entityId: localScript.id,
          payload: localScript,
        });
        setScripts((prev) => [localScript, ...prev]);
        setSyncStatus("offline");
        return localScript;
      }

      const res = await fetch("/api/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = await res.json();
      if (res.status === 409 && json?.code === "SCRIPT_LIMIT_REACHED" && json?.data) {
        throw new ScriptLimitError(
          json.error || "Script limit reached.",
          json.data as ScriptLimitPayload
        );
      }
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to create script.");
      }
      const created: ScriptDTO = { ...json.data.script, syncStatus: "synced" };
      const deletedId = json.data.deletedScriptId as string | null | undefined;
      if (deletedId) {
        await deleteLocalScript(deletedId);
      }
      await putLocalScript(created, "synced");
      setScripts((prev) => [
        created,
        ...prev.filter((s) => !deletedId || s.id !== deletedId),
      ]);
      return created;
    },
    []
  );

  const updateScript = useCallback(
    async (
      id: string,
      patch: Partial<Pick<ScriptDTO, "title" | "content" | "richContent" | "folderId" | "isFavourite">>
    ): Promise<ScriptDTO> => {
      const existing = scripts.find((s) => s.id === id);
      const now = new Date().toISOString();
      const nextContent = patch.content ?? existing?.content ?? "";
      const wordCount = countWords(nextContent);
      const optimistic: ScriptDTO = {
        ...(existing ?? {
          id,
          title: "Untitled Script",
          content: "",
          folderId: null,
          isFavourite: false,
          wordCount: 0,
          estimatedDuration: 0,
          createdAt: now,
          updatedAt: now,
        }),
        ...patch,
        wordCount,
        estimatedDuration: estimateDurationSeconds(wordCount),
        updatedAt: now,
        syncStatus: isOnline ? "pending" : "offline",
      };

      setScripts((prev) => prev.map((s) => (s.id === id ? optimistic : s)));
      await putLocalScript(optimistic, optimistic.syncStatus);

      if (!isOnline || existing?.localOnly) {
        await queueCoalescedScriptAction({
          action: existing?.localOnly ? "create" : "update",
          entityId: id,
          payload: existing?.localOnly ? optimistic : patch,
        });
        return optimistic;
      }

      const res = await fetch(`/api/scripts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to update script.");
      }
      const saved: ScriptDTO = { ...json.data.script, syncStatus: "synced" };
      await putLocalScript(saved, "synced");
      setScripts((prev) => prev.map((s) => (s.id === id ? saved : s)));
      setSyncStatus("synced");
      return saved;
    },
    [isOnline, scripts]
  );

  const deleteScript = useCallback(
    async (id: string) => {
      const existing = scripts.find((s) => s.id === id);
      setScripts((prev) => prev.filter((s) => s.id !== id));
      await deleteLocalScript(id);

      if (existing?.localOnly) {
        return;
      }

      if (!isOnline) {
        await queueCoalescedScriptAction({
          action: "delete",
          entityId: id,
        });
        setSyncStatus("offline");
        return;
      }

      const res = await fetch(`/api/scripts/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || "Failed to delete script.");
      }
    },
    [isOnline, scripts]
  );

  const duplicateScript = useCallback(
    async (script: ScriptDTO, replaceScriptId?: string) => {
      return createScript({
        title: `${script.title} (Copy)`,
        content: script.content,
        richContent: script.richContent,
        folderId: script.folderId,
        isFavourite: false,
        replaceScriptId,
      });
    },
    [createScript]
  );

  const createFolder = useCallback(async (name: string): Promise<FolderDTO> => {
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || "Failed to create folder.");
    }
    const folder: FolderDTO = json.data.folder;
    setFolders((prev) => [...prev, folder].sort((a, b) => a.name.localeCompare(b.name)));
    return folder;
  }, []);

  const deleteFolder = useCallback(async (id: string) => {
    const res = await fetch(`/api/folders/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      throw new Error(json?.error || "Failed to delete folder.");
    }
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setScripts((prev) => prev.map((s) => (s.folderId === id ? { ...s, folderId: null } : s)));
  }, []);

  return {
    scripts,
    folders,
    loading,
    syncStatus,
    isOnline,
    error,
    refresh,
    createScript,
    updateScript,
    deleteScript,
    duplicateScript,
    createFolder,
    deleteFolder,
  };
}
