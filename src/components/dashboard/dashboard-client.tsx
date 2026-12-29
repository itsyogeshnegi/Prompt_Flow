"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Clock,
  FileText,
  Film,
  Plus,
  Star,
  ArrowRight,
  RefreshCw,
  CloudOff,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useOnlineStatus } from "@/hooks/use-online-status";
import {
  getAllLocalRecordings,
  getAllLocalScripts,
  putManyLocalScripts,
} from "@/lib/pwa/indexed-db";
import { flushOfflineSyncQueue, subscribeOfflineSync } from "@/lib/pwa/offline-sync";
import { MAX_SCRIPTS_PER_USER } from "@/lib/constants";
import { formatDuration, formatRelativeDate, formatBytes } from "@/lib/utils";
import type { LocalRecordingRecord, ScriptDTO, SyncStatus } from "@/types";

export function DashboardClient({ userName }: { userName?: string }) {
  const isOnline = useOnlineStatus();
  const [scripts, setScripts] = useState<ScriptDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [localRecordings, setLocalRecordings] = useState<LocalRecordingRecord[]>([]);

  const refresh = useCallback(async () => {
    // Hydrate instantaneously from IndexedDB
    try {
      const [cachedScripts, cachedRecs] = await Promise.all([
        getAllLocalScripts(),
        getAllLocalRecordings(),
      ]);
      if (cachedScripts.length > 0) setScripts(cachedScripts);
      setLocalRecordings(cachedRecs);
    } catch {
      // ignore IndexedDB read errors
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncStatus("offline");
      setLoading(false);
      return;
    }

    try {
      await flushOfflineSyncQueue();
      // Single-trip lean dashboard request (replaces separate /scripts + /folders calls)
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data?.scripts)) {
          const remote: ScriptDTO[] = json.data.scripts.map((s: ScriptDTO) => ({
            ...s,
            syncStatus: "synced",
          }));
          const localAll = await getAllLocalScripts().catch(() => []);
          const localPending = localAll.filter(
            (s) => s.localOnly || s.syncStatus === "pending"
          );
          const mergedMap = new Map<string, ScriptDTO>();
          for (const s of remote) mergedMap.set(s.id, s);
          for (const p of localPending) {
            const match = mergedMap.get(p.id);
            if (!match || new Date(p.updatedAt).getTime() > new Date(match.updatedAt).getTime()) {
              mergedMap.set(p.id, p);
            }
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          setScripts(merged);
          await putManyLocalScripts(merged).catch(() => {});
          setSyncStatus(localPending.length > 0 ? "pending" : "synced");
        }
      }
    } catch {
      setSyncStatus("offline");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (isOnline) {
        void refresh();
      } else {
        setSyncStatus("offline");
        void refresh();
      }
    }, 0);
    return () => clearTimeout(t);
  }, [isOnline, refresh]);

  useEffect(() => {
    return subscribeOfflineSync((event) => {
      if (event.type === "synced" && event.syncedCount > 0) {
        void refresh();
      } else if (event.type === "pending" && event.count > 0) {
        setSyncStatus(navigator.onLine ? "pending" : "offline");
      }
    });
  }, [refresh]);

  const favouriteScripts = useMemo(
    () => scripts.filter((s) => s.isFavourite).slice(0, 4),
    [scripts]
  );

  const recentScripts = useMemo(() => scripts.slice(0, 5), [scripts]);

  const combinedRecordings = useMemo(
    () =>
      localRecordings
        .map((r) => ({
          id: r.id,
          title: r.title,
          duration: r.duration,
          fileSize: r.fileSize || r.blob?.size || 0,
          createdAt: r.createdAt,
          storageType: "local" as const,
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 5),
    [localRecordings]
  );

  const totalRecordings = localRecordings.length;
  const totalWords = useMemo(
    () => scripts.reduce((sum, s) => sum + (s.wordCount || 0), 0),
    [scripts]
  );

  const greetingName = userName?.split(" ")[0] || "Creator";

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Welcome back, {greetingName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your scripts, teleprompter, and recording studio in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              syncStatus === "offline"
                ? "warning"
                : syncStatus === "pending"
                ? "default"
                : "success"
            }
          >
            {syncStatus === "offline" ? (
              <>
                <CloudOff className="h-3 w-3" />
                Offline
              </>
            ) : syncStatus === "pending" ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin" />
                Syncing
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3 w-3" />
                Synced
              </>
            )}
          </Badge>
          {isOnline && (
            <Button variant="ghost" size="icon-sm" onClick={() => void refresh()} title="Refresh">
              <RefreshCw className="h-4 w-4" />
            </Button>
          )}
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button variant="secondary" asChild size="sm" className="flex-1 sm:flex-none">
              <Link href="/scripts/new">
                <Plus className="h-4 w-4" />
                New Script
              </Link>
            </Button>
            <Button asChild size="sm" className="flex-1 sm:flex-none">
              <Link href="/studio">
                <Camera className="h-4 w-4" />
                Quick Record
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Total Scripts</span>
              <FileText className="h-4 w-4 text-accent" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight">
              {scripts.length}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                / {MAX_SCRIPTS_PER_USER}
              </span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Recordings</span>
              <Film className="h-4 w-4 text-accent" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight">{totalRecordings}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Favourites</span>
              <Star className="h-4 w-4 text-warning" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight">
              {scripts.filter((s) => s.isFavourite).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium">Words Written</span>
              <Clock className="h-4 w-4 text-success" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight">
              {totalWords.toLocaleString()}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Grid */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-3">
        {/* Recent Scripts */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="min-w-0 truncate">Recent Scripts</CardTitle>
            <Button variant="ghost" size="sm" asChild className="shrink-0">
              <Link href="/scripts">
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="min-w-0">
            {loading && scripts.length === 0 ? (
              <div className="space-y-2.5 py-2">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-lg border border-border bg-surface-secondary/50"
                  />
                ))}
              </div>
            ) : recentScripts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center px-4">
                <FileText className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">No scripts yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Write your first script and open it right inside the teleprompter.
                </p>
                <Button size="sm" className="mt-4" asChild>
                  <Link href="/scripts/new">
                    <Plus className="h-4 w-4" />
                    Create New Script
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentScripts.map((script) => (
                  <div
                    key={script.id}
                    className="flex min-w-0 items-center justify-between gap-2.5 py-3 first:pt-1 last:pb-1"
                  >
                    <Link
                      href={`/scripts/${script.id}`}
                      className="min-w-0 flex-1 overflow-hidden group"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="min-w-0 truncate text-sm font-medium text-foreground group-hover:text-accent transition-colors">
                          {script.title}
                        </p>
                        {script.isFavourite && (
                          <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {script.wordCount} words · {formatDuration(script.estimatedDuration)} read ·{" "}
                        {formatRelativeDate(script.updatedAt)}
                      </p>
                    </Link>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="outline" size="sm" asChild className="h-8 px-2.5 sm:px-3">
                        <Link href={`/studio?scriptId=${script.id}`} aria-label="Record script">
                          <Camera className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Record</span>
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Favourites */}
        <Card className="min-w-0">
          <CardHeader className="pb-3">
            <CardTitle className="flex min-w-0 items-center gap-2">
              <Star className="h-4 w-4 shrink-0 text-warning" />
              <span className="truncate">Favourite Scripts</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0">
            {favouriteScripts.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Star scripts you record often to keep them pinned here.
              </p>
            ) : (
              <div className="space-y-2">
                {favouriteScripts.map((script) => (
                  <Link
                    key={script.id}
                    href={`/scripts/${script.id}/prompt`}
                    className="block min-w-0 overflow-hidden rounded-lg border border-border bg-surface-secondary/40 p-3 transition-colors hover:border-border-strong"
                  >
                    <p className="truncate text-sm font-medium">{script.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {formatDuration(script.estimatedDuration)} est. · Open teleprompter
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Recordings */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="min-w-0 truncate">Recent Recordings</CardTitle>
          <Button variant="ghost" size="sm" asChild className="shrink-0">
            <Link href="/recordings">
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="min-w-0">
          {combinedRecordings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-8 text-center px-4">
              <Film className="mx-auto h-7 w-7 text-muted-foreground" />
              <p className="mt-2.5 text-sm font-medium">No recordings yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Open the Recording Studio to capture your first take locally on this device.
              </p>
              <Button size="sm" variant="secondary" className="mt-4" asChild>
                <Link href="/studio">Open Studio</Link>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {combinedRecordings.map((rec) => (
                <Link
                  key={rec.id}
                  href={`/recordings?id=${rec.id}`}
                  className="flex min-w-0 items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 group"
                >
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <p className="truncate text-sm font-medium group-hover:text-accent transition-colors">
                      {rec.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {formatDuration(rec.duration)} · {formatBytes(rec.fileSize)} ·{" "}
                      {formatRelativeDate(rec.createdAt)}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    Local
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
