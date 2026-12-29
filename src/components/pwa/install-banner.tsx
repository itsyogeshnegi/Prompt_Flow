"use client";

import { useEffect, useState } from "react";
import { Download, Share, PlusSquare, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "promptflow_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function isIosSafariBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return isIos;
}

export function IosInstallInstructions({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Install PromptFlow on iPhone</DialogTitle>
          <DialogDescription>
            Apple Safari does not offer an automatic install button. Follow these four quick steps
            to add PromptFlow to your Home Screen:
          </DialogDescription>
        </DialogHeader>
        <ol className="space-y-3 py-2 text-sm text-foreground">
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
              1
            </span>
            <span>Open this website in <strong>Safari</strong> on your iPhone or iPad.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
              2
            </span>
            <span className="flex items-center gap-1.5 flex-wrap">
              Tap the <strong>Share</strong> icon <Share className="inline h-4 w-4 text-accent" /> at the bottom of Safari.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
              3
            </span>
            <span className="flex items-center gap-1.5 flex-wrap">
              Scroll and select <strong>Add to Home Screen</strong>{" "}
              <PlusSquare className="inline h-4 w-4 text-accent" />.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
              4
            </span>
            <span>Tap <strong>Add</strong> in the top-right corner to launch PromptFlow full-screen.</span>
          </li>
        </ol>
        <Button onClick={() => onOpenChange(false)} className="w-full">
          Got it
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [iosDialogOpen, setIosDialogOpen] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || isRunningStandalone()) return;

    const lastDismissed = Number(window.localStorage.getItem(DISMISS_KEY) || "0");
    if (lastDismissed && Date.now() - lastDismissed < DISMISS_TTL_MS) {
      return;
    }

    const initTimer = setTimeout(() => {
      setDismissed(false);
      if (isIosSafariBrowser()) {
        setShowIosBanner(true);
      }
    }, 0);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setDismissed(false);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setShowIosBanner(false);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      clearTimeout(initTimer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage error
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) {
      setIosDialogOpen(true);
      return;
    }
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      dismiss();
    }
  };

  if (dismissed || (!deferredPrompt && !showIosBanner)) {
    return <IosInstallInstructions open={iosDialogOpen} onOpenChange={setIosDialogOpen} />;
  }

  return (
    <>
      <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] left-3 right-3 z-40 mx-auto max-w-md rounded-2xl border border-border-strong bg-surface/95 p-3.5 shadow-2xl backdrop-blur-md sm:left-auto sm:right-5 sm:bottom-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Download className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Install PromptFlow</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {deferredPrompt
                ? "Add PromptFlow to your device for full-screen studio recording and offline script access."
                : "Add PromptFlow to your iPhone Home Screen for an app-like recording studio."}
            </p>
            <div className="mt-3 flex items-center gap-2">
              <Button size="sm" onClick={handleInstall}>
                {deferredPrompt ? "Install App" : "How to Install"}
              </Button>
              <Button size="sm" variant="ghost" onClick={dismiss}>
                Not now
              </Button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss install banner"
            onClick={dismiss}
            className="rounded-md p-1 text-muted-foreground hover:bg-surface-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <IosInstallInstructions open={iosDialogOpen} onOpenChange={setIosDialogOpen} />
    </>
  );
}
