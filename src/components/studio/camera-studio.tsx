"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Layers,
  LayoutPanelTop,
  Maximize2,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  SwitchCamera,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { usePreferences } from "@/hooks/use-preferences";
import {
  buildMediaConstraints,
  extractTrackCapabilities,
  FPS_OPTIONS,
  getCameraErrorMessage,
  isMediaDevicesSupported,
  listMediaDevices,
  optimizeCameraTrack,
  RESOLUTION_PRESETS,
  type DeviceOption,
} from "@/lib/camera/capabilities";
import {
  createSafeMediaRecorder,
  generateVideoThumbnail,
  getSuggestedBitrate,
  isMediaRecorderSupported,
} from "@/lib/recorder/mime-types";
import { fixWebmDuration } from "@/lib/recorder/fix-webm-duration";
import { fixMp4DurationAndRemux } from "@/lib/recorder/fix-mp4-duration";
import {
  deleteLocalRecording,
  getAllLocalScripts,
  saveLocalRecording,
  updateLocalRecordingMeta,
} from "@/lib/pwa/indexed-db";
import { cn, formatDuration, generateLocalId } from "@/lib/utils";
import type {
  CameraFacing,
  LocalRecordingRecord,
  RecordingLayout,
  ResolutionPreset,
  ScriptDTO,
} from "@/types";
import {
  TeleprompterSurface,
  type TeleprompterSurfaceHandle,
} from "@/components/teleprompter/teleprompter-surface";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useWakeLock } from "@/hooks/use-wake-lock";

const RecordingPreviewPanel = dynamic(
  () =>
    import("./recording-preview-panel").then((mod) => ({
      default: mod.RecordingPreviewPanel,
    })),
  { ssr: false }
);

type RecordState = "idle" | "countdown" | "recording" | "paused";

export function CameraStudio() {
  const searchParams = useSearchParams();
  const initialScriptId = searchParams.get("scriptId") || "";
  const { preferences, updatePreferences } = usePreferences();

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prompterRef = useRef<TeleprompterSurfaceHandle | null>(null);
  const activeMsRef = useRef(0);
  const segmentStartRef = useRef<number | null>(null);

  const [scripts, setScripts] = useState<ScriptDTO[]>([]);
  const [selectedScriptId, setSelectedScriptId] = useState<string>(initialScriptId);
  const [customScriptText, setCustomScriptText] = useState("");
  const [scriptTitle, setScriptTitle] = useState("Quick Recording");

  // Camera & Mic state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingOverride, setFacingOverride] = useState<CameraFacing | null>(null);
  const facing: CameraFacing = facingOverride ?? preferences.preferredCamera;
  const setFacing = (next: CameraFacing) => setFacingOverride(next);
  const [cameras, setCameras] = useState<DeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<DeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [audioMuted, setAudioMuted] = useState(false);
  const [supportedResolutions, setSupportedResolutions] = useState<ResolutionPreset[]>([
    "720p",
    "1080p",
    "auto",
  ]);
  const [supportedFps, setSupportedFps] = useState<number[]>([24, 30]);
  const [actualSpec, setActualSpec] = useState<{ w: number; h: number; fps: number } | null>(null);
  const [mimeLabel, setMimeLabel] = useState<string>("");

  // Layout & Teleprompter state
  const [layoutOverride, setLayoutOverride] = useState<RecordingLayout | null>(null);
  const layout: RecordingLayout = layoutOverride ?? preferences.defaultLayout;
  const setLayout = (next: RecordingLayout) => setLayoutOverride(next);
  const [isPromptPlaying, setIsPromptPlaying] = useState(false);
  const [hideControls, setHideControls] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scriptPickerOpen, setScriptPickerOpen] = useState(false);

  // Recording state
  const [recordState, setRecordState] = useState<RecordState>("idle");
  const [countdown, setCountdown] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewRecording, setPreviewRecording] = useState<LocalRecordingRecord | null>(null);

  // Load scripts (local IndexedDB first, then server)
  useEffect(() => {
    let cancelled = false;
    const loadScripts = async () => {
      const local = await getAllLocalScripts().catch(() => []);
      if (!cancelled && local.length > 0) {
        setScripts(local);
        if (initialScriptId) {
          const match = local.find((s) => s.id === initialScriptId);
          if (match) {
            setCustomScriptText(match.content);
            setScriptTitle(match.title);
          }
        }
      }

      if (navigator.onLine) {
        try {
          const res = await fetch("/api/scripts", { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            if (!cancelled && json?.success && Array.isArray(json.data?.scripts)) {
              const list = json.data.scripts as ScriptDTO[];
              setScripts(list);
              if (initialScriptId) {
                const match = list.find((s) => s.id === initialScriptId);
                if (match) {
                  setCustomScriptText(match.content);
                  setScriptTitle(match.title);
                }
              }
            }
          }
        } catch {
          // keep local scripts
        }
      }
    };
    void loadScripts();
    return () => {
      cancelled = true;
    };
  }, [initialScriptId]);

  // Stop media tracks cleanly
  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setCameraActive(false);
    setActualSpec(null);
  }, []);

  // Request & start camera preview with dynamic fallback
  const startCamera = useCallback(
    async (opts?: {
      nextFacing?: CameraFacing;
      nextResolution?: ResolutionPreset;
      nextFps?: number;
      nextCamId?: string;
      nextMicId?: string;
    }) => {
      setCameraError(null);
      if (!isMediaDevicesSupported()) {
        setCameraError(
          "Your browser does not support camera access. Use Safari on iOS or Chrome on Android over HTTPS."
        );
        return;
      }

      stopCameraStream();

      const useFacing = opts?.nextFacing ?? facing;
      const useRes = opts?.nextResolution ?? preferences.preferredResolution;
      const useFps = opts?.nextFps ?? preferences.preferredFps;
      const useCamId = opts?.nextCamId ?? selectedCameraId;
      const useMicId = opts?.nextMicId ?? selectedMicId;

      const tryAcquire = async (res: ResolutionPreset, fps: number, camId?: string) => {
        const constraints = buildMediaConstraints({
          facing: useFacing,
          resolution: res,
          fps,
          cameraDeviceId: camId || undefined,
          microphoneDeviceId: useMicId || undefined,
          audioEnabled: true,
        });
        return navigator.mediaDevices.getUserMedia(constraints);
      };

      try {
        let stream: MediaStream;
        try {
          stream = await tryAcquire(useRes, useFps, useCamId);
        } catch (err) {
          // Safe fallback if OverconstrainedError occurs on mobile
          if (err instanceof Error && err.name === "OverconstrainedError") {
            stream = await tryAcquire("auto", 30, undefined);
            toast.info("Selected camera preset isn't supported — switched to Auto.");
          } else {
            throw err;
          }
        }

        // Apply native 1x zoom, continuous autofocus/exposure, and disable software resize
        await optimizeCameraTrack(stream);

        streamRef.current = stream;

        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          await videoPreviewRef.current.play().catch(() => {});
        }

        const caps = extractTrackCapabilities(stream);
        setSupportedResolutions(caps.supportedResolutions);
        setSupportedFps(caps.supportedFps);
        setActualSpec({ w: caps.width, h: caps.height, fps: caps.frameRate });
        setCameraActive(true);

        const devices = await listMediaDevices();
        setCameras(devices.cameras);
        setMicrophones(devices.microphones);

        // Apply current mute flag
        for (const track of stream.getAudioTracks()) {
          track.enabled = !audioMuted;
        }
      } catch (err) {
        const msg = getCameraErrorMessage(err);
        setCameraError(msg);
        setCameraActive(false);
      }
    },
    [
      facing,
      preferences.preferredResolution,
      preferences.preferredFps,
      selectedCameraId,
      selectedMicId,
      audioMuted,
      stopCameraStream,
    ]
  );

  // Sync mute state on live stream
  useEffect(() => {
    if (!streamRef.current) return;
    for (const track of streamRef.current.getAudioTracks()) {
      track.enabled = !audioMuted;
    }
  }, [audioMuted]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Recording elapsed timer
  useEffect(() => {
    if (recordState === "recording") {
      timerRef.current = setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [recordState]);

  const beginMediaRecorder = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) {
      toast.error("Enable your camera before recording.");
      return;
    }
    if (!isMediaRecorderSupported()) {
      toast.error("Video recording (MediaRecorder API) isn't supported in this browser.");
      return;
    }

    try {
      chunksRef.current = [];
      const videoTrack = stream.getVideoTracks()[0];
      const trackSettings = videoTrack?.getSettings ? videoTrack.getSettings() : {};
      const { recorder, mimeType } = createSafeMediaRecorder(stream, {
        videoBitsPerSecond: getSuggestedBitrate(
          preferences.preferredResolution,
          trackSettings.width ?? actualSpec?.w,
          trackSettings.height ?? actualSpec?.h
        ),
        audioBitsPerSecond: 192_000,
      });
      setMimeLabel(mimeType);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        // Compute exact active recording time (excluding paused intervals)
        if (segmentStartRef.current !== null) {
          activeMsRef.current += Math.max(0, Date.now() - segmentStartRef.current);
          segmentStartRef.current = null;
        }
        const totalMs = Math.max(activeMsRef.current, 1000);
        activeMsRef.current = 0;

        const rawMime = recorder.mimeType || mimeType || "video/mp4";
        const baseMime = rawMime.split(";")[0].trim().toLowerCase() || "video/mp4";

        const rawChunks = chunksRef.current;
        chunksRef.current = [];
        let blob = new Blob(rawChunks, { type: baseMime });

        if (blob.size === 0) {
          toast.error("Recording was empty (0 bytes). Please try again.");
          return;
        }

        // Repair container headers so Android Gallery, iOS Photos, and WhatsApp read the FULL duration
        if (baseMime.includes("webm")) {
          blob = await fixWebmDuration(blob, totalMs);
        } else if (baseMime.includes("mp4")) {
          blob = await fixMp4DurationAndRemux(blob, totalMs);
        }

        const durationSec = Math.max(1, Math.round(totalMs / 1000));
        const thumb = await generateVideoThumbnail(blob).catch(() => null);
        const timestampLabel = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });

        const recRecord: LocalRecordingRecord = {
          id: generateLocalId("rec"),
          scriptId: selectedScriptId || null,
          scriptTitle,
          title: `${scriptTitle} (${timestampLabel})`,
          blob,
          thumbnailBlob: thumb,
          mimeType: baseMime,
          duration: durationSec,
          fileSize: blob.size,
          width: actualSpec?.w,
          height: actualSpec?.h,
          createdAt: new Date().toISOString(),
        };

        try {
          await saveLocalRecording(recRecord);
          toast.success(`Recording saved locally (${formatDuration(durationSec)}).`);
        } catch {
          toast.warning(
            "Browser storage is full/restricted — tap Download now to save this video to your device."
          );
        }
        // Always open preview so the user can watch & download even if IndexedDB failed
        setPreviewRecording(recRecord);
      };

      recorder.onerror = () => {
        segmentStartRef.current = null;
        toast.error("Recording encountered an error.");
        setRecordState("idle");
        setIsPromptPlaying(false);
      };

      activeMsRef.current = 0;
      segmentStartRef.current = Date.now();
      // IMPORTANT: Call start() WITHOUT a timeslice argument!
      // Passing start(1000) causes Android Chrome's MP4 MediaRecorder to emit 1-second
      // fragmented MP4 chunks (moof+mdat); Android Gallery apps then play ONLY the first
      // 1-second fragment even though the full file size is saved on disk.
      recorder.start();
      setElapsedSec(0);
      setRecordState("recording");
      setIsPromptPlaying(true);
      if (preferences.hideControlsWhileRecording) setHideControls(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start recording.");
    }
  }, [
    preferences.preferredResolution,
    preferences.hideControlsWhileRecording,
    selectedScriptId,
    scriptTitle,
    actualSpec,
  ]);

  const handleStartRecord = useCallback(() => {
    if (!cameraActive) {
      void startCamera();
      toast.info("Camera permission requested. Tap Record again once preview appears.");
      return;
    }
    if (preferences.countdownDuration > 0) {
      setCountdown(preferences.countdownDuration);
      setRecordState("countdown");
    } else {
      beginMediaRecorder();
    }
  }, [cameraActive, startCamera, preferences.countdownDuration, beginMediaRecorder]);

  // Countdown tick
  useEffect(() => {
    if (recordState !== "countdown") return;
    if (countdown <= 0) {
      beginMediaRecorder();
      return;
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [recordState, countdown, beginMediaRecorder]);

  const handleStopRecord = useCallback(() => {
    const rec = recorderRef.current;
    if (segmentStartRef.current !== null) {
      activeMsRef.current += Math.max(0, Date.now() - segmentStartRef.current);
      segmentStartRef.current = null;
    }
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    setRecordState("idle");
    setIsPromptPlaying(false);
    setHideControls(false);
  }, []);

  const handlePauseResumeRecord = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording" && typeof rec.pause === "function") {
      if (segmentStartRef.current !== null) {
        activeMsRef.current += Math.max(0, Date.now() - segmentStartRef.current);
        segmentStartRef.current = null;
      }
      rec.pause();
      setRecordState("paused");
      setIsPromptPlaying(false);
    } else if (rec.state === "paused" && typeof rec.resume === "function") {
      segmentStartRef.current = Date.now();
      rec.resume();
      setRecordState("recording");
      setIsPromptPlaying(true);
    } else {
      toast.info("Pause/resume isn't supported by this browser's recorder.");
    }
  }, []);

  const handleSwitchCamera = () => {
    const nextFacing: CameraFacing = facing === "user" ? "environment" : "user";
    setFacing(nextFacing);
    setSelectedCameraId("");
    updatePreferences({ preferredCamera: nextFacing });
    if (cameraActive) {
      void startCamera({ nextFacing, nextCamId: "" });
    }
  };

  const isRecording = recordState === "recording" || recordState === "paused";
  // Keep phone/laptop screen awake while recording or prompting
  useWakeLock(isRecording || isPromptPlaying);

  // Pause live preview rendering while Review Take modal is open to cool GPU/battery
  useEffect(() => {
    const vid = videoPreviewRef.current;
    if (!vid || !streamRef.current) return;
    if (previewRecording) {
      vid.pause();
    } else if (cameraActive) {
      void vid.play().catch(() => {});
    }
  }, [previewRecording, cameraActive]);
  const overlayPosClass =
    preferences.overlayPosition === "top"
      ? "top-[calc(env(safe-area-inset-top,0px)+3.6rem)] sm:top-16"
      : preferences.overlayPosition === "center"
      ? "top-1/2 -translate-y-1/2"
      : "bottom-6 sm:bottom-8";

  return (
    <div className="relative flex h-dvh w-screen flex-col overflow-hidden bg-[#09090B] text-zinc-50 select-none">
      {/* Camera Layer */}
      <div
        className={cn(
          "relative overflow-hidden bg-[#09090B]",
          layout === "below" ? "h-[46%] shrink-0 border-b border-zinc-800" : "flex-1 min-h-0"
        )}
      >
        <video
          ref={videoPreviewRef}
          autoPlay
          playsInline
          muted
          style={{ filter: "none" }}
          className={cn(
            "h-full w-full object-contain bg-black transition-opacity duration-300",
            facing === "user" && "scale-x-[-1]",
            !cameraActive && "opacity-0",
            layout === "teleprompter" && "opacity-25"
          )}
        />

        {/* Camera Prompt / Error State */}
        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#09090B]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-400">
              <CameraOff className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold">Camera preview is off</h1>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">
              {cameraError ||
                "Tap Enable Camera to grant camera and microphone access. On mobile, PromptFlow defaults to your front-facing lens."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Button onClick={() => void startCamera()}>
                <Camera className="h-4 w-4" />
                Enable Camera
              </Button>
              <Button variant="secondary" asChild>
                <Link href="/dashboard">Back to Dashboard</Link>
              </Button>
            </div>
          </div>
        )}

        {/* Top Studio Bar */}
        {!hideControls && (
          <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pb-6 pt-3 sm:px-5 pt-safe">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                variant="ghost"
                size="icon-sm"
                asChild
                className="bg-black/45 text-white hover:bg-black/70"
              >
                <Link href="/dashboard">
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </Button>
              <button
                type="button"
                onClick={() => setScriptPickerOpen(true)}
                className="truncate rounded-lg border border-white/15 bg-black/55 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-black/75 cursor-pointer max-w-[165px] sm:max-w-xs"
              >
                {scriptTitle || "Select Script"}
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isRecording && (
                <Badge
                  variant="error"
                  className="bg-black/75 border-error/50 text-white font-mono backdrop-blur-md"
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full bg-error",
                      recordState === "recording" && "animate-pulse-rec"
                    )}
                  />
                  {formatDuration(elapsedSec)}
                </Badge>
              )}
              {!isRecording && actualSpec && (
                <span className="hidden rounded-full border border-white/15 bg-black/55 px-2.5 py-1 font-mono text-[10px] text-zinc-200 backdrop-blur-md sm:inline-block">
                  {actualSpec.w}×{actualSpec.h} · {actualSpec.fps}fps
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                className="bg-black/45 text-white hover:bg-black/70"
                onClick={() => setHideControls(true)}
                title="Hide controls"
              >
                <EyeOff className="h-4 w-4" />
              </Button>
            </div>
          </header>
        )}

        {/* Lens Alignment Guide Indicator */}
        {layout === "overlay" && cameraActive && !hideControls && (
          <div className="pointer-events-none absolute left-1/2 top-2 z-20 hidden -translate-x-1/2 items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-zinc-300 backdrop-blur-sm sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Keep eyes near lens
          </div>
        )}

        {/* Overlay Script Layout (near camera lens, NO blur filter over camera feed) */}
        {layout === "overlay" && (
          <div
            className={cn(
              "absolute left-1/2 z-20 h-[38%] max-h-[340px] w-[94%] max-w-2xl -translate-x-1/2 overflow-hidden rounded-2xl border border-white/15 shadow-2xl transition-all sm:h-[36%] sm:w-[82%]",
              overlayPosClass
            )}
            style={{ backgroundColor: `rgba(9, 9, 11, ${preferences.overlayOpacity})` }}
          >
            <TeleprompterSurface
              ref={prompterRef}
              text={customScriptText}
              isPlaying={isPromptPlaying}
              speed={preferences.scrollSpeed}
              fontSize={preferences.fontSize}
              lineSpacing={preferences.lineSpacing}
              textWidth={100}
              textAlign={preferences.textAlign}
              mirrorMode={preferences.mirrorMode}
              highlightLine={preferences.highlightLine}
              voiceScrollEnabled={preferences.voiceScrollEnabled}
              overlayMode
              paddingTopClass="pt-10 pb-[60%]"
              onReachEnd={() => setIsPromptPlaying(false)}
            />
          </div>
        )}

        {/* Teleprompter-First Fullscreen Layout */}
        {layout === "teleprompter" && (
          <div
            className="absolute inset-0 z-20 transition-all"
            style={{
              backgroundColor: `rgba(9, 9, 11, ${Math.max(0.7, preferences.overlayOpacity)})`,
            }}
          >
            <TeleprompterSurface
              ref={prompterRef}
              text={customScriptText}
              isPlaying={isPromptPlaying}
              speed={preferences.scrollSpeed}
              fontSize={preferences.fontSize}
              lineSpacing={preferences.lineSpacing}
              textWidth={preferences.textWidth}
              textAlign={preferences.textAlign}
              mirrorMode={preferences.mirrorMode}
              highlightLine={preferences.highlightLine}
              voiceScrollEnabled={preferences.voiceScrollEnabled}
              onReachEnd={() => setIsPromptPlaying(false)}
            />
          </div>
        )}

        {/* Countdown Overlay */}
        {recordState === "countdown" && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/50 backdrop-blur-xs">
            <span className="font-mono text-8xl font-semibold text-white">{countdown}</span>
          </div>
        )}

        {/* Reveal Controls Button when hidden */}
        {hideControls && (
          <div className="fixed right-4 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-40 flex items-center gap-2 pr-safe">
            {isRecording && (
              <Badge variant="error" className="bg-black/80 border-error/50 text-white font-mono">
                <span className="h-2 w-2 rounded-full bg-error animate-pulse-rec" />
                {formatDuration(elapsedSec)}
              </Badge>
            )}
            <button
              type="button"
              onClick={() => setHideControls(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Controls
            </button>
          </div>
        )}
      </div>

      {/* Below-Preview Script Layout */}
      {layout === "below" && (
        <div className="relative flex-1 min-h-0 bg-[#09090B]">
          <TeleprompterSurface
            ref={prompterRef}
            text={customScriptText}
            isPlaying={isPromptPlaying}
            speed={preferences.scrollSpeed}
            fontSize={Math.min(preferences.fontSize, 44)}
            lineSpacing={preferences.lineSpacing}
            textWidth={94}
            textAlign={preferences.textAlign}
            mirrorMode={preferences.mirrorMode}
            highlightLine={preferences.highlightLine}
            voiceScrollEnabled={preferences.voiceScrollEnabled}
            overlayMode
            paddingTopClass="pt-10 pb-[60%]"
            onReachEnd={() => setIsPromptPlaying(false)}
          />
        </div>
      )}

      {/* Bottom Studio Control Dock */}
      {!hideControls && (
        <div className="z-30 border-t border-zinc-800/90 bg-zinc-950/94 px-3 pt-2.5 backdrop-blur-md pb-[max(env(safe-area-inset-bottom,0px),0.75rem)] sm:px-5 sm:py-3">
          {/* Mobile quick script & layout row */}
          <div className="mx-auto mb-2.5 flex max-w-4xl items-center justify-between gap-2 sm:hidden">
            <div className="flex items-center gap-1">
              <Button
                variant={isPromptPlaying ? "default" : "secondary"}
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => setIsPromptPlaying((p) => !p)}
              >
                {isPromptPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPromptPlaying ? "Pause" : "Scroll"}
              </Button>
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={() => {
                  setIsPromptPlaying(false);
                  prompterRef.current?.restart();
                }}
                title="Restart script"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
              {(
                [
                  { id: "overlay", label: "Overlay" },
                  { id: "below", label: "Below" },
                  { id: "teleprompter", label: "Full" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setLayout(item.id);
                    updatePreferences({ defaultLayout: item.id });
                  }}
                  className={cn(
                    "rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    layout === item.id
                      ? "bg-accent text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mx-auto grid max-w-4xl grid-cols-3 items-center gap-2 sm:flex sm:justify-between sm:gap-2.5">
            {/* Left quick switches */}
            <div className="flex items-center justify-start gap-1.5">
              <Button
                variant="secondary"
                size="icon"
                className="h-10 w-10 rounded-full sm:h-8 sm:w-8 sm:rounded-md"
                onClick={handleSwitchCamera}
                title="Switch front/rear camera"
              >
                <SwitchCamera className="h-4 w-4" />
              </Button>
              <Button
                variant={audioMuted ? "destructive" : "secondary"}
                size="icon"
                className="h-10 w-10 rounded-full sm:h-8 sm:w-8 sm:rounded-md"
                onClick={() => setAudioMuted((m) => !m)}
                title={audioMuted ? "Unmute microphone" : "Mute microphone"}
              >
                {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </Button>
              <Button
                variant="secondary"
                size="icon-sm"
                className="hidden sm:inline-flex"
                onClick={() => {
                  setIsPromptPlaying(false);
                  prompterRef.current?.restart();
                }}
                title="Restart script"
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
              <Button
                variant={isPromptPlaying ? "default" : "secondary"}
                size="icon-sm"
                className="hidden sm:inline-flex"
                onClick={() => setIsPromptPlaying((p) => !p)}
                title={isPromptPlaying ? "Pause script scroll" : "Start script scroll"}
              >
                {isPromptPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Center Primary Record Controls */}
            <div className="flex items-center justify-center gap-2.5">
              {isRecording && (
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={handlePauseResumeRecord}
                  title={recordState === "paused" ? "Resume recording" : "Pause recording"}
                  className="h-10 w-10 rounded-full"
                >
                  {recordState === "paused" ? (
                    <Play className="h-4 w-4" />
                  ) : (
                    <Pause className="h-4 w-4" />
                  )}
                </Button>
              )}

              {isRecording ? (
                <button
                  type="button"
                  onClick={handleStopRecord}
                  aria-label="Stop recording"
                  className="flex h-16 w-16 sm:h-14 sm:w-14 items-center justify-center rounded-full border-4 border-white/85 bg-error/25 transition-transform active:scale-95 cursor-pointer"
                >
                  <Square className="h-5 w-5 fill-error text-error" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartRecord}
                  aria-label="Start recording"
                  className="flex h-16 w-16 sm:h-14 sm:w-14 items-center justify-center rounded-full border-4 border-white/90 bg-transparent p-1 transition-transform active:scale-95 cursor-pointer"
                >
                  <span className="h-full w-full rounded-full bg-error" />
                </button>
              )}
            </div>

            {/* Right layout & settings */}
            <div className="flex items-center justify-end gap-1.5">
              <div className="hidden items-center gap-1 sm:flex">
                {(
                  [
                    { id: "overlay", icon: Layers, title: "Floating overlay" },
                    { id: "below", icon: LayoutPanelTop, title: "Script below" },
                    { id: "teleprompter", icon: Maximize2, title: "Teleprompter-first" },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <Button
                      key={item.id}
                      variant={layout === item.id ? "default" : "secondary"}
                      size="icon-sm"
                      title={item.title}
                      onClick={() => {
                        setLayout(item.id);
                        updatePreferences({ defaultLayout: item.id });
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </Button>
                  );
                })}
              </div>
              <Button
                variant={settingsOpen ? "default" : "secondary"}
                size="sm"
                className="h-10 rounded-full px-3.5 sm:h-9 sm:rounded-lg sm:px-3"
                onClick={() => setSettingsOpen((s) => !s)}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden sm:inline">Studio</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Studio Settings Drawer */}
      {settingsOpen && !hideControls && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+8.5rem)] right-3 left-3 z-40 mx-auto max-h-[60dvh] max-w-md overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-900/95 p-4 sm:p-5 shadow-2xl backdrop-blur-lg sm:bottom-24 sm:left-auto sm:right-5 sm:max-h-[70vh] sm:w-96">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Studio Settings</h2>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="rounded-md p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            {/* Layout selector (mobile-friendly) */}
            <div className="space-y-1.5">
              <span className="text-zinc-300">Recording Layout</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "overlay", label: "Overlay" },
                    { id: "below", label: "Below" },
                    { id: "teleprompter", label: "Prompter" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={layout === item.id ? "default" : "secondary"}
                    onClick={() => {
                      setLayout(item.id);
                      updatePreferences({ defaultLayout: item.id });
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>

            {layout === "overlay" && (
              <>
                <div className="space-y-1.5">
                  <span className="text-zinc-300">Overlay Position</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["top", "center", "bottom"] as const).map((pos) => (
                      <Button
                        key={pos}
                        size="sm"
                        variant={preferences.overlayPosition === pos ? "default" : "secondary"}
                        onClick={() => updatePreferences({ overlayPosition: pos })}
                        className="capitalize"
                      >
                        {pos === "top" ? "Near Lens" : pos}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-300">Overlay Opacity</span>
                    <span className="font-mono">
                      {Math.round(preferences.overlayOpacity * 100)}%
                    </span>
                  </div>
                  <Slider
                    value={[preferences.overlayOpacity]}
                    min={0.15}
                    max={0.95}
                    step={0.05}
                    onValueChange={([v]) =>
                      updatePreferences({ overlayOpacity: Number(v.toFixed(2)) })
                    }
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-zinc-300">Scroll Speed</span>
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
                <span className="text-zinc-300">Text Size</span>
                <span className="font-mono">{preferences.fontSize}px</span>
              </div>
              <Slider
                value={[preferences.fontSize]}
                min={18}
                max={72}
                onValueChange={([v]) => updatePreferences({ fontSize: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="text-zinc-300">Resolution</span>
                <Select
                  value={preferences.preferredResolution}
                  disabled={isRecording}
                  className="h-8 text-xs bg-zinc-950 border-zinc-700"
                  onChange={(e) => {
                    const nextRes = e.target.value as ResolutionPreset;
                    updatePreferences({ preferredResolution: nextRes });
                    if (cameraActive) void startCamera({ nextResolution: nextRes });
                  }}
                >
                  {RESOLUTION_PRESETS.filter((r) => supportedResolutions.includes(r.id)).map(
                    (preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    )
                  )}
                </Select>
              </div>
              <div className="space-y-1">
                <span className="text-zinc-300">Frame Rate</span>
                <Select
                  value={String(preferences.preferredFps)}
                  disabled={isRecording}
                  className="h-8 text-xs bg-zinc-950 border-zinc-700"
                  onChange={(e) => {
                    const nextFps = Number(e.target.value);
                    updatePreferences({ preferredFps: nextFps });
                    if (cameraActive) void startCamera({ nextFps });
                  }}
                >
                  {FPS_OPTIONS.filter((f) => supportedFps.includes(f)).map((fps) => (
                    <option key={fps} value={fps}>
                      {fps} FPS
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {cameras.length > 1 && (
              <div className="space-y-1">
                <span className="text-zinc-300">Camera Device</span>
                <Select
                  value={selectedCameraId}
                  disabled={isRecording}
                  className="h-8 text-xs bg-zinc-950 border-zinc-700"
                  onChange={(e) => {
                    setSelectedCameraId(e.target.value);
                    if (cameraActive) void startCamera({ nextCamId: e.target.value });
                  }}
                >
                  <option value="">Default ({facing === "user" ? "Front" : "Rear"})</option>
                  {cameras.map((cam) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {microphones.length > 1 && (
              <div className="space-y-1">
                <span className="text-zinc-300">Microphone</span>
                <Select
                  value={selectedMicId}
                  disabled={isRecording}
                  className="h-8 text-xs bg-zinc-950 border-zinc-700"
                  onChange={(e) => {
                    setSelectedMicId(e.target.value);
                    if (cameraActive) void startCamera({ nextMicId: e.target.value });
                  }}
                >
                  <option value="">Default Microphone</option>
                  {microphones.map((mic) => (
                    <option key={mic.deviceId} value={mic.deviceId}>
                      {mic.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-zinc-300">Countdown</span>
              <div className="flex items-center gap-1">
                {[0, 3, 5, 10].map((sec) => (
                  <Button
                    key={sec}
                    size="sm"
                    variant={preferences.countdownDuration === sec ? "default" : "secondary"}
                    className="h-7 px-2 text-xs"
                    onClick={() => updatePreferences({ countdownDuration: sec })}
                  >
                    {sec === 0 ? "Off" : `${sec}s`}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <FlipHorizontal2 className="h-3.5 w-3.5 text-accent" />
                Mirror script text
              </span>
              <Switch
                checked={preferences.mirrorMode}
                onCheckedChange={(v) => updatePreferences({ mirrorMode: v })}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-zinc-300">App Theme</span>
              <ThemeToggle showLabel />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-zinc-300">Hide controls while recording</span>
              <Switch
                checked={preferences.hideControlsWhileRecording}
                onCheckedChange={(v) => updatePreferences({ hideControlsWhileRecording: v })}
              />
            </div>

            {(actualSpec || mimeLabel) && (
              <div className="space-y-1 border-t border-zinc-800 pt-2.5 text-[11px] font-mono text-zinc-400">
                {actualSpec && (
                  <p>
                    Camera: {actualSpec.w}×{actualSpec.h} · {actualSpec.fps}fps
                  </p>
                )}
                {mimeLabel && <p>Format: {mimeLabel}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Script Picker Modal */}
      {scriptPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Select or Paste Script</h2>
              <button
                type="button"
                onClick={() => setScriptPickerOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto">
              <div>
                <p className="mb-1.5 text-xs font-medium text-zinc-400">Saved Scripts</p>
                {scripts.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-700 p-3 text-xs text-zinc-400">
                    No saved scripts found yet. Paste text below or{" "}
                    <Link href="/scripts/new" className="text-accent underline">
                      create one
                    </Link>
                    .
                  </p>
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {scripts.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedScriptId(s.id);
                          setScriptTitle(s.title);
                          setCustomScriptText(s.content);
                          prompterRef.current?.restart();
                          setScriptPickerOpen(false);
                        }}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer",
                          selectedScriptId === s.id
                            ? "border-accent bg-accent/15 text-white"
                            : "border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-600"
                        )}
                      >
                        <p className="font-medium truncate">{s.title}</p>
                        <p className="text-[11px] text-zinc-500">
                          {s.wordCount} words · {formatDuration(s.estimatedDuration)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5 border-t border-zinc-800 pt-3">
                <p className="text-xs font-medium text-zinc-400">Or paste quick script text</p>
                <Textarea
                  value={customScriptText}
                  onChange={(e) => {
                    setCustomScriptText(e.target.value);
                    if (!scriptTitle || scriptTitle === "Quick Recording") {
                      setScriptTitle("Quick Recording");
                    }
                  }}
                  placeholder="Paste your script here to prompt immediately…"
                  className="min-h-[140px] bg-zinc-950 border-zinc-700 text-sm"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setScriptPickerOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Recording Preview Modal (local storage only) */}
      {previewRecording && (
        <RecordingPreviewPanel
          recording={previewRecording}
          onClose={() => setPreviewRecording(null)}
          onRename={async (id, newTitle) => {
            await updateLocalRecordingMeta(id, { title: newTitle });
            setPreviewRecording((prev) => (prev ? { ...prev, title: newTitle } : null));
          }}
          onDelete={async (id) => {
            await deleteLocalRecording(id);
            toast.success("Recording deleted.");
          }}
        />
      )}

      {/* Refresh button accessible if preview fails */}
      {cameraError && (
        <button
          type="button"
          onClick={() => void startCamera()}
          className="fixed bottom-24 left-1/2 z-30 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          Retry Camera
        </button>
      )}
    </div>
  );
}
