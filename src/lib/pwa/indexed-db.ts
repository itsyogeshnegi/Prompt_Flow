"use client";

import type { LocalRecordingRecord, ScriptDTO, SyncStatus } from "@/types";

const DB_NAME = "promptflow_db";
const DB_VERSION = 1;

const STORE_SCRIPTS = "scripts";
const STORE_DRAFTS = "drafts";
const STORE_RECORDINGS = "recordings";
const STORE_SYNC_QUEUE = "sync_queue";

export interface SyncQueueItem {
  id: string;
  entityType: "script";
  action: "create" | "update" | "delete";
  entityId: string;
  payload?: Partial<ScriptDTO>;
  timestamp: number;
}

export interface LocalDraftRecord {
  key: string;
  title: string;
  content: string;
  richContent?: string;
  folderId: string | null;
  updatedAt: string;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!isBrowser()) {
    return Promise.reject(new Error("IndexedDB is not available in this environment."));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
        const store = db.createObjectStore(STORE_SCRIPTS, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
        store.createIndex("userId", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_RECORDINGS)) {
        const store = db.createObjectStore(STORE_RECORDINGS, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        const store = db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: "id" });
        store.createIndex("timestamp", "timestamp", { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("Failed to open IndexedDB"));
    };
  });

  return dbPromise;
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = operation(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

// --- Scripts ---
export async function getAllLocalScripts(userId?: string): Promise<ScriptDTO[]> {
  if (!isBrowser()) return [];
  const all = await txPromise<ScriptDTO[]>(STORE_SCRIPTS, "readonly", (s) => s.getAll());
  const filtered = userId ? all.filter((s) => !s.userId || s.userId === userId) : all;
  return filtered.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function getLocalScript(id: string): Promise<ScriptDTO | undefined> {
  if (!isBrowser()) return undefined;
  return txPromise<ScriptDTO | undefined>(STORE_SCRIPTS, "readonly", (s) => s.get(id));
}

export async function putLocalScript(
  script: ScriptDTO,
  syncStatus?: SyncStatus
): Promise<void> {
  if (!isBrowser()) return;
  const record: ScriptDTO = syncStatus ? { ...script, syncStatus } : script;
  await txPromise(STORE_SCRIPTS, "readwrite", (s) => s.put(record));
}

export async function putManyLocalScripts(scripts: ScriptDTO[]): Promise<void> {
  if (!isBrowser() || scripts.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SCRIPTS, "readwrite");
    const store = tx.objectStore(STORE_SCRIPTS);
    for (const script of scripts) {
      store.put(script);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalScript(id: string): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_SCRIPTS, "readwrite", (s) => s.delete(id));
}

// --- Drafts ---
export async function saveLocalDraft(draft: LocalDraftRecord): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_DRAFTS, "readwrite", (s) => s.put(draft));
}

export async function getLocalDraft(key: string): Promise<LocalDraftRecord | undefined> {
  if (!isBrowser()) return undefined;
  return txPromise<LocalDraftRecord | undefined>(STORE_DRAFTS, "readonly", (s) => s.get(key));
}

export async function deleteLocalDraft(key: string): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_DRAFTS, "readwrite", (s) => s.delete(key));
}

// --- Sync Queue ---
export async function enqueueSyncAction(item: SyncQueueItem): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_SYNC_QUEUE, "readwrite", (s) => s.put(item));
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  if (!isBrowser()) return [];
  const items = await txPromise<SyncQueueItem[]>(STORE_SYNC_QUEUE, "readonly", (s) =>
    s.getAll()
  );
  return items.sort((a, b) => a.timestamp - b.timestamp);
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_SYNC_QUEUE, "readwrite", (s) => s.delete(id));
}

export async function clearSyncQueue(): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_SYNC_QUEUE, "readwrite", (s) => s.clear());
}

// --- Local Video Recordings ---
export async function saveLocalRecording(record: LocalRecordingRecord): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_RECORDINGS, "readwrite", (s) => s.put(record));
}

export async function getAllLocalRecordings(): Promise<LocalRecordingRecord[]> {
  if (!isBrowser()) return [];
  const list = await txPromise<LocalRecordingRecord[]>(STORE_RECORDINGS, "readonly", (s) =>
    s.getAll()
  );
  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getLocalRecording(
  id: string
): Promise<LocalRecordingRecord | undefined> {
  if (!isBrowser()) return undefined;
  return txPromise<LocalRecordingRecord | undefined>(STORE_RECORDINGS, "readonly", (s) =>
    s.get(id)
  );
}

export async function updateLocalRecordingMeta(
  id: string,
  patch: Partial<Pick<LocalRecordingRecord, "title" | "cloudUrl">>
): Promise<LocalRecordingRecord | null> {
  if (!isBrowser()) return null;
  const existing = await getLocalRecording(id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  await saveLocalRecording(updated);
  return updated;
}

export async function deleteLocalRecording(id: string): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_RECORDINGS, "readwrite", (s) => s.delete(id));
}

export async function clearAllLocalRecordings(): Promise<void> {
  if (!isBrowser()) return;
  await txPromise(STORE_RECORDINGS, "readwrite", (s) => s.clear());
}

// --- Storage Usage Estimate ---
export async function getStorageUsageInfo(): Promise<{
  usedBytes: number;
  quotaBytes: number | null;
  recordingsCount: number;
  recordingsBytes: number;
  scriptsCount: number;
}> {
  if (!isBrowser()) {
    return {
      usedBytes: 0,
      quotaBytes: null,
      recordingsCount: 0,
      recordingsBytes: 0,
      scriptsCount: 0,
    };
  }

  let usedBytes = 0;
  let quotaBytes: number | null = null;
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      usedBytes = estimate.usage ?? 0;
      quotaBytes = estimate.quota ?? null;
    }
  } catch {
    // Ignore unsupported storage estimate API
  }

  try {
    const [recordings, scripts] = await Promise.all([
      getAllLocalRecordings(),
      getAllLocalScripts(),
    ]);
    const recordingsBytes = recordings.reduce((sum, r) => sum + (r.fileSize || r.blob?.size || 0), 0);
    return {
      usedBytes: usedBytes || recordingsBytes,
      quotaBytes,
      recordingsCount: recordings.length,
      recordingsBytes,
      scriptsCount: scripts.length,
    };
  } catch {
    return {
      usedBytes,
      quotaBytes,
      recordingsCount: 0,
      recordingsBytes: 0,
      scriptsCount: 0,
    };
  }
}
