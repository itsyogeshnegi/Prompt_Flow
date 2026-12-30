import type { CameraFacing, ResolutionPreset } from "@/types";

export interface DeviceOption {
  deviceId: string;
  label: string;
  kind: "videoinput" | "audioinput";
}

export interface ResolutionSpec {
  id: ResolutionPreset;
  label: string;
  width: number;
  height: number;
}

export const RESOLUTION_PRESETS: ResolutionSpec[] = [
  { id: "720p", label: "720p HD", width: 1280, height: 720 },
  { id: "1080p", label: "1080p Full HD", width: 1920, height: 1080 },
  { id: "4k", label: "4K Ultra HD", width: 3840, height: 2160 },
  { id: "auto", label: "Auto (Best)", width: 1920, height: 1080 },
];

export const FPS_OPTIONS = [24, 30, 60] as const;

export function isMediaDevicesSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  );
}

export function isPortraitViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerHeight > window.innerWidth;
}

export async function listMediaDevices(): Promise<{
  cameras: DeviceOption[];
  microphones: DeviceOption[];
}> {
  if (!isMediaDevicesSupported() || !navigator.mediaDevices.enumerateDevices) {
    return { cameras: [], microphones: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cameras: DeviceOption[] = [];
  const microphones: DeviceOption[] = [];

  let camIdx = 1;
  let micIdx = 1;

  for (const device of devices) {
    if (device.kind === "videoinput") {
      cameras.push({
        deviceId: device.deviceId,
        label: device.label || `Camera ${camIdx++}`,
        kind: "videoinput",
      });
    } else if (device.kind === "audioinput") {
      microphones.push({
        deviceId: device.deviceId,
        label: device.label || `Microphone ${micIdx++}`,
        kind: "audioinput",
      });
    }
  }

  return { cameras, microphones };
}

export function buildMediaConstraints(params: {
  facing: CameraFacing;
  resolution: ResolutionPreset;
  fps: number;
  cameraDeviceId?: string;
  microphoneDeviceId?: string;
  audioEnabled?: boolean;
}): MediaStreamConstraints {
  // Request sharp native HD without forcing a mismatched portrait aspect ratio
  // (forcing 9:16 on a landscape sensor causes Android drivers to digitally zoom/crop).
  const videoConstraints: MediaTrackConstraints = {
    facingMode: params.cameraDeviceId ? undefined : { ideal: params.facing },
    deviceId: params.cameraDeviceId ? { exact: params.cameraDeviceId } : undefined,
  };

  if (params.resolution === "auto") {
    // Request crisp native Full HD at 30fps (avoids Chrome's 640x480 default AND
    // prevents 60fps from cutting shutter time in half and adding indoor grain on selfie cams).
    videoConstraints.width = { ideal: 1920 };
    videoConstraints.height = { ideal: 1080 };
    videoConstraints.frameRate = { ideal: 30, max: 30 };
  } else {
    const spec = RESOLUTION_PRESETS.find((r) => r.id === params.resolution) ?? RESOLUTION_PRESETS[1];
    videoConstraints.width = { ideal: spec.width };
    videoConstraints.height = { ideal: spec.height };
    videoConstraints.frameRate = { ideal: params.fps };
  }

  const audioConstraints: boolean | MediaTrackConstraints =
    params.audioEnabled === false
      ? false
      : {
          deviceId: params.microphoneDeviceId ? { exact: params.microphoneDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
          channelCount: 1,
        };

  return {
    video: videoConstraints,
    audio: audioConstraints,
  };
}

/**
 * Optimizes an acquired camera track in-place without zooming or cropping:
 * - Disables software crop/downscale where supported (resizeMode: "none")
 * - Ensures zoom stays at native 1.0x when exposed by the camera driver
 * - Enables continuous autofocus, auto-exposure, and auto white-balance where supported
 */
export async function optimizeCameraTrack(stream: MediaStream): Promise<void> {
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack) return;

  // Hint the hardware video encoder to preserve crisp facial/edge detail instead of aggressive smoothing
  try {
    if ("contentHint" in videoTrack) {
      videoTrack.contentHint = "detail";
    }
  } catch {
    // ignore unsupported contentHint
  }

  if (typeof videoTrack.getCapabilities !== "function") return;

  try {
    const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
      focusMode?: string[];
      exposureMode?: string[];
      whiteBalanceMode?: string[];
      resizeMode?: string[];
      zoom?: { min: number; max: number };
      sharpness?: { min: number; max: number };
    };

    const advanced: Record<string, unknown> = {};

    if (caps.resizeMode?.includes("none")) {
      advanced.resizeMode = "none";
    }
    if (caps.focusMode?.includes("continuous")) {
      advanced.focusMode = "continuous";
    }
    if (caps.exposureMode?.includes("continuous")) {
      advanced.exposureMode = "continuous";
    }
    if (caps.whiteBalanceMode?.includes("continuous")) {
      advanced.whiteBalanceMode = "continuous";
    }
    if (caps.zoom && caps.zoom.min <= 1 && caps.zoom.max >= 1) {
      advanced.zoom = 1;
    }

    if (Object.keys(advanced).length > 0) {
      await videoTrack.applyConstraints({
        advanced: [advanced as MediaTrackConstraintSet],
      });
    }

    // If the front sensor delivered a soft resolution (< 720p) while capable of >= 1080p,
    // upgrade cleanly using the sensor's native landscape/portrait orientation (no crop/zoom).
    const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
    const curMax = Math.max(settings.width ?? 0, settings.height ?? 0);
    const capMaxW = caps.width?.max ?? 0;
    const capMaxH = caps.height?.max ?? 0;
    if (curMax > 0 && curMax < 1200 && Math.max(capMaxW, capMaxH) >= 1280) {
      const targetW = Math.min(capMaxW, 1920);
      const targetH = Math.min(capMaxH, 1080);
      await videoTrack
        .applyConstraints({
          width: { ideal: targetW },
          height: { ideal: targetH },
        })
        .catch(() => {});
    }
  } catch {
    // Some browsers/drivers ignore advanced constraints — fail silently without interrupting preview
  }
}

export function extractTrackCapabilities(stream: MediaStream): {
  width: number;
  height: number;
  frameRate: number;
  supportedResolutions: ResolutionPreset[];
  supportedFps: number[];
  facingMode?: string;
} {
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack) {
    return {
      width: 0,
      height: 0,
      frameRate: 0,
      supportedResolutions: ["720p", "auto"],
      supportedFps: [30],
    };
  }

  const settings = videoTrack.getSettings ? videoTrack.getSettings() : {};
  const capabilities =
    typeof videoTrack.getCapabilities === "function" ? videoTrack.getCapabilities() : null;

  const maxDim = Math.max(
    capabilities?.width?.max ?? settings.width ?? 1280,
    capabilities?.height?.max ?? settings.height ?? 720
  );
  const maxFps = capabilities?.frameRate?.max ?? settings.frameRate ?? 30;
  const minFps = capabilities?.frameRate?.min ?? 15;

  const supportedResolutions: ResolutionPreset[] = ["auto"];
  if (maxDim >= 1200) supportedResolutions.unshift("720p");
  if (maxDim >= 1800) supportedResolutions.splice(1, 0, "1080p");
  if (maxDim >= 3600) supportedResolutions.splice(2, 0, "4k");

  const supportedFps = FPS_OPTIONS.filter((f) => f >= minFps && f <= Math.ceil(maxFps));
  if (supportedFps.length === 0) supportedFps.push(30);

  return {
    width: settings.width ?? 0,
    height: settings.height ?? 0,
    frameRate: Math.round(settings.frameRate ?? 30),
    supportedResolutions: Array.from(new Set(supportedResolutions)),
    supportedFps,
    facingMode: settings.facingMode,
  };
}

export function getCameraErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Unable to access your camera or microphone. Please check browser permissions.";
  }
  switch (err.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera or microphone permission was denied. Allow access in your browser or iPhone Settings, then try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No camera or microphone was found on this device.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your camera or microphone is already in use by another app. Close it and retry.";
    case "OverconstrainedError":
      return "The selected video quality isn't supported by this camera. Switched to a safer preset.";
    case "SecurityError":
      return "Camera access requires a secure HTTPS connection (or localhost).";
    default:
      return err.message || "Could not start the camera preview.";
  }
}
