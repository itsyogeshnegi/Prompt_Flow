"use client";

import {
  deleteLocalDraft,
  deleteLocalScript,
  enqueueSyncAction,
  getAllLocalScripts,
  getSyncQueue,
  putLocalScript,
  removeSyncQueueItem,
  type SyncQueueItem,
} from "./indexed-db";
import { countWords, estimateDurationSeconds, generateLocalId } from "@/lib/utils";
import type { ScriptDTO } from "@/types";
import type { ScriptLimitPayload } from "@/components/scripts/script-limit-dialog";

export type OfflineSyncEvent =
  | { type: "synced"; syncedCount: number; failedCount: number }
  | { type: "pending"; count: number }
  | {
      type: "limit";
      queueItemId: string;
      localScriptId: string;
      title: string;
      payload: ScriptLimitPayload;
    };

type Listener = (event: OfflineSyncEvent) => void;
const listeners = new Set<Listener>();

export function subscribeOfflineSync(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: OfflineSyncEvent) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // ignore listener errors
    }
  }
}

let flushPromise: Promise<{ syncedCount: number; failedCount: number }> | null = null;

/**
 * Coalesces a script edit/create/delete into the IndexedDB sync queue
 * so multiple offline edits result in a single clean sync request on reconnect.
 */
export async function queueCoalescedScriptAction(params: {
  action: "create" | "update" | "delete";
  entityId: string;
  payload?: Partial<ScriptDTO>;
}): Promise<void> {
  const queue = await getSyncQueue();
  const existingForEntity = queue.filter(
    (q) => q.entityType === "script" && q.entityId === params.entityId
  );

  // If deleting a script that was only created offline, just drop both from the queue
  if (
    params.action === "delete" &&
    existingForEntity.some((q) => q.action === "create")
  ) {
    for (const item of existingForEntity) {
      await removeSyncQueueItem(item.id);
    }
    const remaining = await getSyncQueue();
    emit({ type: "pending", count: remaining.length });
    return;
  }

  // If updating a script that was created offline, fold updates into its create payload
  const existingCreate = existingForEntity.find((q) => q.action === "create");
  if (params.action === "update" && existingCreate) {
    await enqueueSyncAction({
      ...existingCreate,
      payload: {
        ...existingCreate.payload,
        ...params.payload,
        updatedAt: new Date().toISOString(),
      },
      timestamp: Date.now(),
    });
    const remaining = await getSyncQueue();
    emit({ type: "pending", count: remaining.length });
    return;
  }

  // Remove older queued updates for the same script and replace with latest state
  for (const item of existingForEntity) {
    await removeSyncQueueItem(item.id);
  }

  const queueId = `script_${params.entityId}_${params.action}`;
  const mergedPayload =
    params.action === "update"
      ? {
          ...existingForEntity[existingForEntity.length - 1]?.payload,
          ...params.payload,
        }
      : params.payload;

  await enqueueSyncAction({
    id: queueId,
    entityType: "script",
    action: params.action,
    entityId: params.entityId,
    payload: mergedPayload,
    timestamp: Date.now(),
  });

  const remaining = await getSyncQueue();
  emit({ type: "pending", count: remaining.length });
}

/**
 * Persists a script edit or new script immediately to IndexedDB (both scripts store
 * so teleprompter & camera studio reflect edits right away, plus coalesced sync_queue).
 */
export async function saveScriptLocallyForSync(params: {
  id?: string;
  title: string;
  content: string;
  richContent?: string;
  folderId: string | null;
  isFavourite: boolean;
  isNewLocal?: boolean;
}): Promise<ScriptDTO> {
  const safeTitle = params.title.trim() || "Untitled Script";
  const wordCount = countWords(params.content);
  const now = new Date().toISOString();
  const id = params.id || generateLocalId("script");
  const isLocalOnly = Boolean(params.isNewLocal || !params.id || id.startsWith("script_"));

  const record: ScriptDTO = {
    id,
    title: safeTitle,
    content: params.content,
    richContent: params.richContent,
    folderId: params.folderId,
    isFavourite: params.isFavourite,
    wordCount,
    estimatedDuration: estimateDurationSeconds(wordCount),
    createdAt: now,
    updatedAt: now,
    syncStatus: "pending",
    localOnly: isLocalOnly,
  };

  await putLocalScript(record, "pending");
  await queueCoalescedScriptAction({
    action: isLocalOnly ? "create" : "update",
    entityId: id,
    payload: {
      title: safeTitle,
      content: params.content,
      richContent: params.richContent,
      folderId: params.folderId,
      isFavourite: params.isFavourite,
      updatedAt: now,
    },
  });

  return record;
}

export async function getPendingSyncCount(): Promise<number> {
  try {
    const queue = await getSyncQueue();
    return queue.length;
  } catch {
    return 0;
  }
}

export async function flushOfflineSyncQueue(options?: {
  replaceScriptIdForItem?: { queueItemId: string; replaceScriptId: string };
}): Promise<{ syncedCount: number; failedCount: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { syncedCount: 0, failedCount: 0 };
  }

  if (flushPromise) return flushPromise;

  flushPromise = (async () => {
    const queue: SyncQueueItem[] = await getSyncQueue().catch(() => []);
    if (queue.length === 0) {
      return { syncedCount: 0, failedCount: 0 };
    }

    let syncedCount = 0;
    let failedCount = 0;

    for (const item of queue) {
      try {
        if (item.action === "create" && item.payload) {
          const replaceScriptId =
            options?.replaceScriptIdForItem?.queueItemId === item.id
              ? options.replaceScriptIdForItem.replaceScriptId
              : undefined;

          const res = await fetch("/api/scripts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: item.payload.title || "Untitled Script",
              content: item.payload.content || "",
              richContent: item.payload.richContent,
              folderId: item.payload.folderId ?? null,
              isFavourite: Boolean(item.payload.isFavourite),
              replaceScriptId,
            }),
          });

          if (res.status === 401) {
            // Not signed in yet — keep queued safely until signed in
            failedCount += 1;
            continue;
          }

          const json = await res.json().catch(() => null);
          if (res.status === 409 && json?.code === "SCRIPT_LIMIT_REACHED" && json?.data) {
            emit({
              type: "limit",
              queueItemId: item.id,
              localScriptId: item.entityId,
              title: item.payload.title || "Untitled Script",
              payload: json.data as ScriptLimitPayload,
            });
            failedCount += 1;
            continue;
          }

          if (res.ok && json?.success && json.data?.script) {
            const deletedId = json.data.deletedScriptId as string | null | undefined;
            if (deletedId) {
              await deleteLocalScript(deletedId).catch(() => {});
            }
            await deleteLocalScript(item.entityId).catch(() => {});
            await deleteLocalDraft(`draft_${item.entityId}`).catch(() => {});
            await deleteLocalDraft("draft_new").catch(() => {});
            await putLocalScript(json.data.script as ScriptDTO, "synced");
            await removeSyncQueueItem(item.id);
            syncedCount += 1;
          } else {
            failedCount += 1;
          }
        } else if (item.action === "update" && item.payload) {
          const res = await fetch(`/api/scripts/${item.entityId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: item.payload.title,
              content: item.payload.content,
              richContent: item.payload.richContent,
              folderId: item.payload.folderId,
              isFavourite: item.payload.isFavourite,
            }),
          });

          if (res.status === 401) {
            failedCount += 1;
            continue;
          }
          if (res.status === 404) {
            await removeSyncQueueItem(item.id);
            continue;
          }
          const json = await res.json().catch(() => null);
          if (res.ok && json?.success && json.data?.script) {
            await putLocalScript(json.data.script as ScriptDTO, "synced");
            await deleteLocalDraft(`draft_${item.entityId}`).catch(() => {});
            await removeSyncQueueItem(item.id);
            syncedCount += 1;
          } else {
            failedCount += 1;
          }
        } else if (item.action === "delete") {
          const res = await fetch(`/api/scripts/${item.entityId}`, {
            method: "DELETE",
          });
          if (res.status === 401) {
            failedCount += 1;
            continue;
          }
          if (res.ok || res.status === 404) {
            await removeSyncQueueItem(item.id);
            syncedCount += 1;
          } else {
            failedCount += 1;
          }
        }
      } catch {
        failedCount += 1;
      }
    }

    const remaining = await getSyncQueue().catch(() => []);
    emit({ type: "pending", count: remaining.length });
    if (syncedCount > 0 || failedCount > 0) {
      emit({ type: "synced", syncedCount, failedCount });
    }
    return { syncedCount, failedCount };
  })().finally(() => {
    flushPromise = null;
  });

  return flushPromise;
}

export async function listPendingLocalScripts(): Promise<ScriptDTO[]> {
  const all = await getAllLocalScripts().catch(() => []);
  return all.filter((s) => s.syncStatus === "pending" || s.localOnly);
}
