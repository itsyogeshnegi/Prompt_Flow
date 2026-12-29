"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Highlighter,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { usePreferences } from "@/hooks/use-preferences";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { getLocalScript } from "@/lib/pwa/indexed-db";
import { isSpeechRecognitionSupported } from "@/lib/teleprompter/voice-tracker";
import { cn, formatDuration } from "@/lib/utils";
import type { ScriptDTO, TextAlignMode } from "@/types";
import {
  TeleprompterSurface,
  type TeleprompterSurfaceHandle,
} from "./teleprompter-surface";

export function StandalonePrompter({ scriptId }: { scriptId: string }) {
  const { preferences, updatePreferences } = usePreferences();
  const surfaceRef = useRef<TeleprompterSurfaceHandle | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [script, setScript] = useState<ScriptDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [hideControls, setHideControls] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lightPrompter, setLightPrompter] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<
    "idle" | "listening" | "unsupported" | "error"
  >("idle");
  const [voiceSupported, setVoiceSupported] = useState(false);

  // Prevent phone screen from sleeping while prompting
  useWakeLock(isPlaying);

  useEffect(() => {
    const t = setTimeout(() => {
      setVoiceSupported(isSpeechRecognitionSupported());
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const local = await getLocalScript(scriptId).catch(() => undefined);
      if (local && !cancelled) setScript(local);

      if (navigator.onLine) {
        try {
          const res = await fetch(`/api/scripts/${scriptId}`, { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            if (!cancelled && json?.success && json.data?.script) {
              setScript(json.data.script as ScriptDTO);
            }
          }
        } catch {
          // keep local copy
        }
      }
      if (!cancelled) setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [scriptId]);

  const startWithCountdown = useCallback(() => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    const cd = preferences.countdownDuration;
    if (cd <= 0) {
      setIsPlaying(true);
      if (preferences.hideControlsWhileRecording) setHideControls(true);
      return;
    }
    setCountdown(cd);
  }, [isPlaying, preferences.countdownDuration, preferences.hideControlsWhileRecording]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      const doneTimer = setTimeout(() => {
        setCountdown(null);
        setIsPlaying(true);
        if (preferences.hideControlsWhileRecording) setHideControls(true);
      }, 0);
      return () => clearTimeout(doneTimer);
    }
    const t = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [countdown, preferences.hideControlsWhileRecording]);

  const handleRestart = useCallback(() => {
    setIsPlaying(false);
    setCountdown(null);
    surfaceRef.current?.restart();
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await rootRef.current?.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      toast.error("Fullscreen isn't available on this device browser.");
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        startWithCountdown();
      } else if (e.key.toLowerCase() === "r") {
        handleRestart();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        updatePreferences({ scrollSpeed: Math.min(100, preferences.scrollSpeed + 4) });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        updatePreferences({ scrollSpeed: Math.max(1, preferences.scrollSpeed - 4) });
      } else if (e.key.toLowerCase() === "m") {
        updatePreferences({ mirrorMode: !preferences.mirrorMode });
      } else if (e.key.toLowerCase() === "f") {
        void toggleFullscreen();
      } else if (e.key === "Escape") {
        setControlsOpen(false);
        setHideControls(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    startWithCountdown,
    handleRestart,
    toggleFullscreen,
    preferences.scrollSpeed,
    preferences.mirrorMode,
    updatePreferences,
  ]);

  const handleVoiceStatus = useCallback(
    (status: "idle" | "listening" | "unsupported" | "error", detail?: string) => {
      setVoiceStatus(status);
      if (detail) {
        toast.info(detail);
        if (status === "unsupported") {
          updatePreferences({ voiceScrollEnabled: false });
        }
      }
    },
    [updatePreferences]
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex h-dvh w-screen flex-col overflow-hidden transition-colors",
        lightPrompter ? "bg-[#FAFAFA] text-zinc-950" : "bg-[#09090B] text-zinc-50"
      )}
    >
      {/* Top Bar */}
      {!hideControls && (
        <header
          className={cn(
            "z-20 flex items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-5 pt-safe backdrop-blur-md",
            lightPrompter
              ? "border-zinc-200 bg-white/90"
              : "border-zinc-800 bg-zinc-950/85"
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon-sm" asChild title="Back to script">
              <Link href={`/scripts/${scriptId}`}>
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {script?.title || (loading ? "Loading…" : "Teleprompter")}
              </p>
              {script && (
                <p className="text-[11px] opacity-60">
                  {script.wordCount} words · ~{formatDuration(script.estimatedDuration)}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {voiceStatus === "listening" && (
              <Badge variant="default" className="hidden sm:inline-flex">
                <Mic className="h-3 w-3 animate-pulse" />
                Voice Sync
              </Badge>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setLightPrompter((l) => !l)}
              title="Toggle prompter theme"
            >
              {lightPrompter ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setHideControls(true)}
              title="Hide controls"
            >
              <EyeOff className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => void toggleFullscreen()}
              title="Toggle fullscreen"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </Button>
            <Button size="sm" asChild className="hidden sm:inline-flex">
              <Link href={`/studio?scriptId=${scriptId}`}>
                <Camera className="h-3.5 w-3.5" />
                Record
              </Link>
            </Button>
          </div>
        </header>
      )}

      {/* Teleprompter Canvas */}
      <div
        className="relative flex-1 min-h-0"
        onDoubleClick={() => setHideControls((h) => !h)}
      >
        <TeleprompterSurface
          ref={surfaceRef}
          text={script?.content || ""}
          isPlaying={isPlaying}
          speed={preferences.scrollSpeed}
          fontSize={preferences.fontSize}
          lineSpacing={preferences.lineSpacing}
          textWidth={preferences.textWidth}
          textAlign={preferences.textAlign}
          mirrorMode={preferences.mirrorMode}
          highlightLine={preferences.highlightLine}
          voiceScrollEnabled={preferences.voiceScrollEnabled}
          onVoiceStatusChange={handleVoiceStatus}
          onReachEnd={() => setIsPlaying(false)}
          lightSurface={lightPrompter}
        />

        {/* Countdown Overlay */}
        {countdown !== null && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-xs">
            <span className="font-mono text-8xl font-semibold text-white">{countdown}</span>
          </div>
        )}

        {/* Reveal Controls Chip */}
        {hideControls && (
          <button
            type="button"
            onClick={() => setHideControls(false)}
            className="fixed right-4 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-30 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            Show Controls
          </button>
        )}
      </div>

      {/* Bottom Transport Dock */}
      {!hideControls && (
        <div
          className={cn(
            "z-20 border-t px-3.5 pt-2.5 backdrop-blur-md pb-[max(env(safe-area-inset-bottom,0px),0.75rem)] sm:px-5 sm:py-3",
            lightPrompter
              ? "border-zinc-200 bg-white/95"
              : "border-zinc-800 bg-zinc-950/92"
          )}
        >
          {/* Compact mobile speed slider row */}
          <div className="mx-auto mb-2.5 flex max-w-3xl items-center gap-3 sm:hidden">
            <span className="text-[11px] font-medium opacity-75 w-16 shrink-0">
              Speed {preferences.scrollSpeed}
            </span>
            <Slider
              value={[preferences.scrollSpeed]}
              min={1}
              max={100}
              step={1}
              onValueChange={([val]) => updatePreferences({ scrollSpeed: val })}
            />
          </div>

          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <Button size="icon" variant="secondary" onClick={handleRestart} title="Restart (R)">
                <RotateCcw className="h-4 w-4" />
              </Button>
              <Button size="lg" onClick={startWithCountdown} className="h-10 px-4 sm:px-5">
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Play
                  </>
                )}
              </Button>
            </div>

            <div className="hidden flex-1 items-center gap-3 px-4 sm:flex">
              <span className="text-xs font-medium opacity-70 w-16 shrink-0">
                Speed {preferences.scrollSpeed}
              </span>
              <Slider
                value={[preferences.scrollSpeed]}
                min={1}
                max={100}
                step={1}
                onValueChange={([val]) => updatePreferences({ scrollSpeed: val })}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant={preferences.mirrorMode ? "default" : "secondary"}
                size="icon-sm"
                onClick={() => updatePreferences({ mirrorMode: !preferences.mirrorMode })}
                title="Mirror mode (M)"
              >
                <FlipHorizontal2 className="h-4 w-4" />
              </Button>
              <Button
                variant={preferences.voiceScrollEnabled ? "default" : "secondary"}
                size="icon-sm"
                onClick={() => {
                  if (!voiceSupported && !preferences.voiceScrollEnabled) {
                    toast.info(
                      "Web Speech API isn't supported in this browser. Standard speed scrolling remains active."
                    );
                    return;
                  }
                  updatePreferences({ voiceScrollEnabled: !preferences.voiceScrollEnabled });
                }}
                title="Voice-controlled scrolling"
              >
                {preferences.voiceScrollEnabled ? (
                  <Mic className="h-4 w-4" />
                ) : (
                  <MicOff className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant={controlsOpen ? "default" : "secondary"}
                size="sm"
                onClick={() => setControlsOpen((o) => !o)}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden sm:inline">Adjust</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-up Controls Drawer */}
      {controlsOpen && !hideControls && (
        <div
          className={cn(
            "fixed bottom-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] right-3 left-3 z-30 mx-auto max-h-[65dvh] max-w-md overflow-y-auto rounded-2xl border p-4 sm:p-5 shadow-2xl backdrop-blur-lg sm:bottom-20 sm:left-auto sm:right-5 sm:w-96",
            lightPrompter
              ? "border-zinc-300 bg-white/95 text-zinc-950"
              : "border-zinc-700 bg-zinc-900/95 text-zinc-50"
          )}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Teleprompter Settings</h2>
            <button
              type="button"
              onClick={() => setControlsOpen(false)}
              className="rounded-md p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span>Scroll Speed</span>
                <span className="font-mono">{preferences.scrollSpeed}</span>
              </div>
              <Slider
                value={[preferences.scrollSpeed]}
                min={1}
                max={100}
                onValueChange={([v]) => updatePreferences({ scrollSpeed: v })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span>Font Size</span>
                <span className="font-mono">{preferences.fontSize}px</span>
              </div>
              <Slider
                value={[preferences.fontSize]}
                min={20}
                max={80}
                onValueChange={([v]) => updatePreferences({ fontSize: v })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span>Line Spacing</span>
                <span className="font-mono">{preferences.lineSpacing.toFixed(1)}×</span>
              </div>
              <Slider
                value={[preferences.lineSpacing]}
                min={1.1}
                max={2.4}
                step={0.1}
                onValueChange={([v]) => updatePreferences({ lineSpacing: Number(v.toFixed(1)) })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span>Text Width</span>
                <span className="font-mono">{preferences.textWidth}%</span>
              </div>
              <Slider
                value={[preferences.textWidth]}
                min={40}
                max={100}
                step={2}
                onValueChange={([v]) => updatePreferences({ textWidth: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span>Alignment</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "left", icon: AlignLeft },
                    { id: "center", icon: AlignCenter },
                    { id: "right", icon: AlignRight },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <Button
                      key={opt.id}
                      type="button"
                      size="icon-sm"
                      variant={preferences.textAlign === opt.id ? "default" : "secondary"}
                      onClick={() =>
                        updatePreferences({ textAlign: opt.id as TextAlignMode })
                      }
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span>Countdown</span>
              <div className="flex items-center gap-1">
                {[0, 3, 5, 10].map((sec) => (
                  <Button
                    key={sec}
                    type="button"
                    size="sm"
                    variant={preferences.countdownDuration === sec ? "default" : "secondary"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => updatePreferences({ countdownDuration: sec })}
                  >
                    {sec === 0 ? "Off" : `${sec}s`}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="flex items-center gap-1.5">
                <Highlighter className="h-3.5 w-3.5 text-accent" />
                Highlight reading line
              </span>
              <Switch
                checked={preferences.highlightLine}
                onCheckedChange={(v) => updatePreferences({ highlightLine: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span>Auto-hide controls on play</span>
              <Switch
                checked={preferences.hideControlsWhileRecording}
                onCheckedChange={(v) => updatePreferences({ hideControlsWhileRecording: v })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
