"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Camera,
  CloudUpload,
  FileText,
  Film,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { getPendingSyncCount, subscribeOfflineSync } from "@/lib/pwa/offline-sync";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scripts", label: "Scripts", icon: FileText },
  { href: "/studio", label: "Studio", icon: Camera },
  { href: "/recordings", label: "Recordings", icon: Film },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  children,
  userName,
  userEmail,
}: {
  children: React.ReactNode;
  userName?: string;
  userEmail?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingSync, setPendingSync] = useState(0);

  useEffect(() => {
    void getPendingSyncCount().then(setPendingSync);
    return subscribeOfflineSync((event) => {
      if (event.type === "pending") {
        setPendingSync(event.count);
      }
    });
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Failed to sign out.");
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col border-r border-border bg-surface/60 sticky top-0 h-screen">
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <Link href="/dashboard">
            <Logo />
          </Link>
        </div>

        <div className="p-3">
          <Button asChild className="w-full justify-start" size="sm">
            <Link href="/scripts/new">
              <Plus className="h-4 w-4" />
              New Script
            </Link>
          </Button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-surface-secondary text-foreground border border-border"
                    : "text-muted-foreground hover:bg-surface-secondary/60 hover:text-foreground border border-transparent"
                )}
              >
                <Icon className={cn("h-4 w-4", active && "text-accent")} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3 space-y-2.5">
          <div className="flex flex-col gap-2 px-1">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-xs font-medium",
                !isOnline
                  ? "text-warning"
                  : pendingSync > 0
                  ? "text-accent"
                  : "text-success"
              )}
            >
              {!isOnline ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  Offline{pendingSync > 0 ? ` (${pendingSync} pending)` : ""}
                </>
              ) : pendingSync > 0 ? (
                <>
                  <CloudUpload className="h-3.5 w-3.5" />
                  {pendingSync} pending sync
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  Online &amp; synced
                </>
              )}
            </span>
            <ThemeToggle showLabel fullWidth />
          </div>

          {(userName || userEmail) && (
            <div className="rounded-lg border border-border bg-surface px-3 py-2">
              <p className="truncate text-xs font-medium text-foreground">{userName || "Creator"}</p>
              {userEmail && (
                <p className="truncate text-[11px] text-muted-foreground">{userEmail}</p>
              )}
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted-foreground hover:text-foreground"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-border bg-background/92 px-3.5 py-2 backdrop-blur-md md:hidden pt-safe">
          <Link href="/dashboard" className="shrink-0">
            <Logo />
          </Link>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                !isOnline
                  ? "border-warning/30 bg-warning/10 text-warning"
                  : pendingSync > 0
                  ? "border-accent/30 bg-accent/10 text-accent"
                  : "border-success/30 bg-success/10 text-success"
              )}
            >
              {!isOnline ? (
                <>
                  <WifiOff className="h-3 w-3" />
                  Offline{pendingSync > 0 ? ` · ${pendingSync}` : ""}
                </>
              ) : pendingSync > 0 ? (
                <>
                  <CloudUpload className="h-3 w-3" />
                  Sync {pendingSync}
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" />
                  Synced
                </>
              )}
            </span>
            <ThemeToggle />
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 overflow-x-clip pb-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] md:pb-8">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface/95 px-1 pt-1.5 backdrop-blur-md md:hidden pb-[max(env(safe-area-inset-bottom,0px),0.45rem)]"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors",
                  active
                    ? "bg-accent/12 text-accent"
                    : "text-muted-foreground active:bg-surface-secondary"
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate max-w-full">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
