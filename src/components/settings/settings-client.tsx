"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  LogOut,
  Send,
  Smartphone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  IosInstallInstructions,
  isIosSafariBrowser,
  isRunningStandalone,
} from "@/components/pwa/install-banner";
import { usePreferences } from "@/hooks/use-preferences";
import { clearAllLocalRecordings, getStorageUsageInfo } from "@/lib/pwa/indexed-db";
import { FPS_OPTIONS, RESOLUTION_PRESETS } from "@/lib/camera/capabilities";
import { formatBytes } from "@/lib/utils";
import type { CameraFacing, RecordingLayout, ResolutionPreset, ThemeMode } from "@/types";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function SettingsClient({
  initialName,
  initialEmail,
}: {
  initialName?: string;
  initialEmail?: string;
}) {
  const router = useRouter();
  const { preferences, updatePreferences } = usePreferences();

  // Profile
  const [name, setName] = useState(initialName || "");
  const [savingProfile, setSavingProfile] = useState(false);

  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Push notifications
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>("default");
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

  // PWA & Storage
  const [standalone, setStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [storage, setStorage] = useState({
    usedBytes: 0,
    quotaBytes: null as number | null,
    recordingsCount: 0,
    recordingsBytes: 0,
    scriptsCount: 0,
  });

  const refreshStorage = useCallback(async () => {
    const info = await getStorageUsageInfo();
    setStorage(info);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setStandalone(isRunningStandalone());
      setIsIos(isIosSafariBrowser());
      void refreshStorage();

      if (
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
      ) {
        setPushSupported(true);
        setPushPermission(Notification.permission);
        navigator.serviceWorker.ready
          .then((reg) => reg.pushManager.getSubscription())
          .then((sub) => setPushSubscribed(Boolean(sub)))
          .catch(() => {});
      }
    }, 0);
    return () => clearTimeout(t);
  }, [refreshStorage]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingProfile(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Update failed.");
      toast.success("Profile updated.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Update failed.");
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleEnableNotifications = async () => {
    if (!pushSupported) {
      toast.error("Push notifications are not supported on this browser.");
      return;
    }
    if (!vapidPublicKey) {
      toast.error("Set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on the server first.");
      return;
    }
    setPushBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== "granted") {
        toast.info("Notification permission was not granted.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Subscription failed.");
      setPushSubscribed(true);
      toast.success("Notifications enabled.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not enable notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisableNotifications = async () => {
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      toast.success("Notifications disabled.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disable notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestNotification = async () => {
    setTestingPush(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "Test failed.");
      toast.success(json.message || "Test notification sent!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send test notification.");
    } finally {
      setTestingPush(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Signed out.");
    router.push("/login");
    router.refresh();
  };

  const storagePercent =
    storage.quotaBytes && storage.quotaBytes > 0
      ? Math.min(100, (storage.usedBytes / storage.quotaBytes) * 100)
      : 0;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your profile, studio defaults, offline storage, and PWA preferences.
        </p>
      </div>

      {/* Profile Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Your creator account details.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">Display Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" value={initialEmail || ""} disabled />
              </div>
            </div>
            <Button type="submit" size="sm" disabled={savingProfile}>
              {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Profile
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Appearance & Teleprompter Defaults */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance & Teleprompter Defaults</CardTitle>
          <CardDescription>
            Changes persist locally and sync automatically to your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Theme</Label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-secondary p-1">
                {(
                  [
                    { id: "dark", label: "Dark" },
                    { id: "light", label: "Light" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePreferences({ theme: opt.id as ThemeMode })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      preferences.theme === opt.id
                        ? "bg-surface text-foreground shadow-xs border border-border"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Default Recording Layout</Label>
              <Select
                value={preferences.defaultLayout}
                onChange={(e) =>
                  updatePreferences({ defaultLayout: e.target.value as RecordingLayout })
                }
              >
                <option value="overlay">Camera with floating overlay</option>
                <option value="below">Camera with script below</option>
                <option value="teleprompter">Teleprompter-first full-screen</option>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <Label>Default Scroll Speed</Label>
              <span className="font-mono text-xs text-muted-foreground">
                {preferences.scrollSpeed}
              </span>
            </div>
            <Slider
              value={[preferences.scrollSpeed]}
              min={1}
              max={100}
              onValueChange={([v]) => updatePreferences({ scrollSpeed: v })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <Label>Default Font Size</Label>
              <span className="font-mono text-xs text-muted-foreground">
                {preferences.fontSize}px
              </span>
            </div>
            <Slider
              value={[preferences.fontSize]}
              min={20}
              max={80}
              onValueChange={([v]) => updatePreferences({ fontSize: v })}
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-sm font-medium">Mirror Text Mode</p>
              <p className="text-xs text-muted-foreground">
                Flip teleprompter text horizontally for beam-splitter glass rigs.
              </p>
            </div>
            <Switch
              checked={preferences.mirrorMode}
              onCheckedChange={(v) => updatePreferences({ mirrorMode: v })}
            />
          </div>
        </CardContent>
      </Card>

      {/* Camera & Recording Defaults */}
      <Card>
        <CardHeader>
          <CardTitle>Camera & Recording Defaults</CardTitle>
          <CardDescription>
            PromptFlow adapts dynamically when a device does not support a selected preset.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Default Camera</Label>
            <Select
              value={preferences.preferredCamera}
              onChange={(e) =>
                updatePreferences({ preferredCamera: e.target.value as CameraFacing })
              }
            >
              <option value="user">Front-facing camera (Selfie)</option>
              <option value="environment">Rear camera</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Default Video Quality</Label>
            <Select
              value={preferences.preferredResolution}
              onChange={(e) =>
                updatePreferences({ preferredResolution: e.target.value as ResolutionPreset })
              }
            >
              {RESOLUTION_PRESETS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Preferred Frame Rate</Label>
            <Select
              value={String(preferences.preferredFps)}
              onChange={(e) => updatePreferences({ preferredFps: Number(e.target.value) })}
            >
              {FPS_OPTIONS.map((fps) => (
                <option key={fps} value={fps}>
                  {fps} FPS
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Countdown Before Recording</Label>
            <Select
              value={String(preferences.countdownDuration)}
              onChange={(e) =>
                updatePreferences({ countdownDuration: Number(e.target.value) })
              }
            >
              <option value="0">Off</option>
              <option value="3">3 seconds</option>
              <option value="5">5 seconds</option>
              <option value="10">10 seconds</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Push Notifications */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-accent" />
            Push Notifications
          </CardTitle>
          <CardDescription>
            Optional reminders sent through Web Push (VAPID). Permission is only requested when
            you click Enable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pushSubscribed ? "success" : "secondary"}>
              {pushSubscribed ? "Enabled on this device" : "Disabled"}
            </Badge>
            <Badge variant="outline">Permission: {pushPermission}</Badge>
            {!vapidPublicKey && (
              <Badge variant="warning">VAPID keys not configured</Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {pushSubscribed ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleTestNotification()}
                  disabled={testingPush}
                >
                  {testingPush ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Send Test Notification
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleDisableNotifications()}
                  disabled={pushBusy}
                >
                  <BellOff className="h-4 w-4" />
                  Disable Notifications
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                onClick={() => void handleEnableNotifications()}
                disabled={pushBusy || !pushSupported}
              >
                {pushBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
                Enable Notifications
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* PWA Installation & Storage */}
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-accent" />
              App Installation (PWA)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {standalone ? (
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-4 w-4" />
                <span>Installed and running in standalone mode.</span>
              </div>
            ) : (
              <>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {isIos
                    ? "On iPhone Safari, use Share → Add to Home Screen to install PromptFlow."
                    : "Install PromptFlow from your browser menu or the install banner for offline access and full-screen recording."}
                </p>
                <Button size="sm" variant="secondary" onClick={() => setIosGuideOpen(true)}>
                  <Download className="h-4 w-4" />
                  iPhone Install Steps
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-accent" />
              Local Storage Usage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1 text-xs text-muted-foreground font-mono">
              <p>
                Used: <span className="text-foreground">{formatBytes(storage.usedBytes)}</span>
                {storage.quotaBytes ? ` / ${formatBytes(storage.quotaBytes)}` : ""}
              </p>
              <p>
                {storage.recordingsCount} local video{storage.recordingsCount === 1 ? "" : "s"} (
                {formatBytes(storage.recordingsBytes)}) · {storage.scriptsCount} cached scripts
              </p>
            </div>
            {storage.quotaBytes && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className="h-full bg-accent transition-all"
                  style={{ width: `${Math.max(1, storagePercent)}%` }}
                />
              </div>
            )}
            <Button
              size="sm"
              variant="outline"
              className="text-error hover:bg-error/10 hover:text-error"
              disabled={storage.recordingsCount === 0}
              onClick={async () => {
                await clearAllLocalRecordings();
                await refreshStorage();
                toast.success("Local video cache cleared.");
              }}
            >
              <Trash2 className="h-4 w-4" />
              Clear Local Videos
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Password & Sign out */}
      <Card>
        <CardHeader>
          <CardTitle>Security & Account</CardTitle>
          <CardDescription>Update your password or sign out of this session.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
            <div className="space-y-1.5">
              <Label htmlFor="currentPassword">Current Password</Label>
              <Input
                id="currentPassword"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <Button type="submit" size="sm" variant="secondary" disabled={savingPassword}>
              {savingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </Button>
          </form>

          <div className="border-t border-border pt-4">
            <Button variant="destructive" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>

      <IosInstallInstructions open={iosGuideOpen} onOpenChange={setIosGuideOpen} />
    </div>
  );
}
