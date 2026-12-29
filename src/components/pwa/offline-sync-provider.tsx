"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import {
  flushOfflineSyncQueue,
  getPendingSyncCount,
  subscribeOfflineSync,
} from "@/lib/pwa/offline-sync";
import type { ScriptLimitPayload } from "@/components/scripts/script-limit-dialog";

const ScriptLimitDialog = dynamic(
  () =>
    import("@/components/scripts/script-limit-dialog").then((mod) => ({
      default: mod.ScriptLimitDialog,
    })),
  { ssr: false }
);

/**
 * Runs globally across all pages (including /studio and /scripts) so offline script edits
 * sync automatically to MongoDB the moment connectivity returns.
 */
export function OfflineSyncProvider() {
  const [limitConflict, setLimitConflict] = useState<{
    queueItemId: string;
    localScriptId: string;
    title: string;
    payload: ScriptLimitPayload;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;

    const unsubscribe = subscribeOfflineSync((event) => {
      if (!mounted) return;
      if (event.type === "synced" && event.syncedCount > 0) {
        toast.success(
          `Back online — synced ${event.syncedCount} offline script change${
            event.syncedCount === 1 ? "" : "s"
          } to MongoDB.`
        );
      } else if (event.type === "limit") {
        setLimitConflict({
          queueItemId: event.queueItemId,
          localScriptId: event.localScriptId,
          title: event.title,
          payload: event.payload,
        });
        toast.info(
          `Offline script "${event.title}" needs to replace one of your 10 saved scripts.`
        );
      }
    });

    const trySync = () => {
      if (typeof navigator !== "undefined" && navigator.onLine) {
        void getPendingSyncCount().then((count) => {
          if (count > 0) {
            void flushOfflineSyncQueue();
          }
        });
      }
    };

    // Sync on mount, reconnect, tab focus, and gentle 30s fallback poll when pending
    trySync();
    const onOnline = () => {
      void getPendingSyncCount().then((count) => {
        if (count > 0) {
          toast.info(`Internet restored — syncing ${count} pending change${count === 1 ? "" : "s"}…`);
          void flushOfflineSyncQueue();
        }
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") trySync();
    };
    const interval = setInterval(trySync, 30_000);

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      mounted = false;
      unsubscribe();
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <ScriptLimitDialog
      open={Boolean(limitConflict)}
      payload={limitConflict?.payload ?? null}
      newScriptTitle={limitConflict?.title}
      busy={busy}
      onCancel={() => setLimitConflict(null)}
      onConfirm={async (deleteScriptId) => {
        if (!limitConflict) return;
        setBusy(true);
        try {
          await flushOfflineSyncQueue({
            replaceScriptIdForItem: {
              queueItemId: limitConflict.queueItemId,
              replaceScriptId: deleteScriptId,
            },
          });
          setLimitConflict(null);
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
