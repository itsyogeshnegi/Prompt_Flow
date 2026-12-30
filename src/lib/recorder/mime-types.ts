import { getExtensionForMimeType } from "@/lib/utils";

export function downloadLocalVideoBlob(blob: Blob, title: string, mimeType: string) {
  // Always create a fresh object URL per download click so React Strict Mode or prior cleanups
  // can never revoke it before Chrome/Safari finishes reading the local file.
  const url = URL.createObjectURL(blob);
  const ext = getExtensionForMimeType(mimeType);
  const safeName = (title.trim() || "promptflow-take")
    .replace(/[^a-zA-Z0-9-_ ]/g, "")
    .trim()
    .replace(/\s+/g, "-");

  const a = document.createElement("a");
  a.style.display = "none";
  a.href = url;
  a.download = `${safeName || "promptflow-take"}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  // Keep blob URL alive long enough for large videos to finish writing to disk
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface MimeTypeSelection {
  mimeType: string;
  extension: string;
  label: string;
}

const CANDIDATE_MP4_FIRST: MimeTypeSelection[] = [
  // Hardware-accelerated H.264 High Profile MP4 preserves maximum facial/lens clarity
  // and plays natively across Android Gallery, iOS Photos, CapCut, WhatsApp, and Instagram.
  { mimeType: 'video/mp4;codecs="avc1.640033,mp4a.40.2"', extension: "mp4", label: "MP4 (H.264 High L5.1/AAC)" },
  { mimeType: 'video/mp4;codecs="avc1.64002A,mp4a.40.2"', extension: "mp4", label: "MP4 (H.264 High L4.2/AAC)" },
  { mimeType: 'video/mp4;codecs="avc1.640028,mp4a.40.2"', extension: "mp4", label: "MP4 (H.264 High/AAC)" },
  { mimeType: 'video/mp4;codecs="avc1.4D4028,mp4a.40.2"', extension: "mp4", label: "MP4 (H.264 Main/AAC)" },
  { mimeType: 'video/mp4;codecs="avc1.42E01E,mp4a.40.2"', extension: "mp4", label: "MP4 (H.264/AAC)" },
  { mimeType: "video/mp4", extension: "mp4", label: "MP4" },
  // Reliable fallback with automatic EBML duration header repair via fixWebmDuration()
  { mimeType: "video/webm;codecs=vp9,opus", extension: "webm", label: "WebM (VP9/Opus)" },
  { mimeType: "video/webm;codecs=vp8,opus", extension: "webm", label: "WebM (VP8/Opus)" },
  { mimeType: "video/webm;codecs=h264,opus", extension: "webm", label: "WebM (H.264/Opus)" },
  { mimeType: "video/webm", extension: "webm", label: "WebM" },
];

export function isMediaRecorderSupported(): boolean {
  return typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined";
}

export function detectSupportedMimeTypes(): MimeTypeSelection[] {
  if (!isMediaRecorderSupported()) return [];
  const canCheck = typeof window.MediaRecorder.isTypeSupported === "function";
  if (!canCheck) return [];
  return CANDIDATE_MP4_FIRST.filter((item) => {
    try {
      return window.MediaRecorder.isTypeSupported(item.mimeType);
    } catch {
      return false;
    }
  });
}

export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function pickBestMimeType(): MimeTypeSelection | null {
  const supported = detectSupportedMimeTypes();
  if (supported.length === 0) return null;

  // On iOS prefer MP4 explicitly (even when WebM is also reported)
  if (isIOSDevice()) {
    const mp4 = supported.find((s) => s.extension === "mp4");
    if (mp4) return mp4;
  }

  return supported[0];
}

export function createSafeMediaRecorder(
  stream: MediaStream,
  options?: {
    preferredMimeType?: string;
    videoBitsPerSecond?: number;
    audioBitsPerSecond?: number;
  }
): { recorder: MediaRecorder; mimeType: string } {
  if (!isMediaRecorderSupported()) {
    throw new Error("MediaRecorder is not supported in this browser.");
  }

  const chosenMime =
    options?.preferredMimeType && MediaRecorder.isTypeSupported(options.preferredMimeType)
      ? options.preferredMimeType
      : pickBestMimeType()?.mimeType;

  const recorderOptions: MediaRecorderOptions = {};
  if (chosenMime) recorderOptions.mimeType = chosenMime;
  if (options?.videoBitsPerSecond) {
    recorderOptions.videoBitsPerSecond = options.videoBitsPerSecond;
  }
  recorderOptions.audioBitsPerSecond = options?.audioBitsPerSecond ?? 128_000;

  const recorder = new MediaRecorder(stream, recorderOptions);
  const effectiveMime = recorder.mimeType || chosenMime || "video/mp4";
  return { recorder, mimeType: effectiveMime };
}

/**
 * Computes crisp video encoding bitrate from the ACTUAL captured track dimensions
 * (prevents soft/muddy output when resolution is "auto" and the sensor captures 1080p+).
 */
export function getSuggestedBitrate(
  resolution: string,
  actualWidth?: number,
  actualHeight?: number
): number {
  const isMobile =
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

  const maxDim = Math.max(actualWidth || 0, actualHeight || 0);
  if (maxDim >= 3000) {
    return isMobile ? 20_000_000 : 24_000_000;
  }
  if (maxDim >= 1800) {
    return isMobile ? 14_000_000 : 16_000_000;
  }
  if (maxDim >= 1200) {
    return isMobile ? 8_000_000 : 10_000_000;
  }

  switch (resolution) {
    case "4k":
      return isMobile ? 20_000_000 : 24_000_000;
    case "1080p":
      return isMobile ? 14_000_000 : 16_000_000;
    case "720p":
      return isMobile ? 8_000_000 : 10_000_000;
    default:
      return isMobile ? 12_000_000 : 14_000_000;
  }
}

export async function generateVideoThumbnail(blob: Blob): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;

    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.remove();
    };

    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, 3500);

    video.onloadeddata = () => {
      video.currentTime = Math.min(0.4, (video.duration || 1) * 0.1);
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        const w = video.videoWidth || 320;
        const h = video.videoHeight || 180;
        const scale = Math.min(1, 480 / Math.max(w, h));
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          clearTimeout(timer);
          cleanup();
          resolve(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (thumb) => {
            clearTimeout(timer);
            cleanup();
            resolve(thumb);
          },
          "image/jpeg",
          0.72
        );
      } catch {
        clearTimeout(timer);
        cleanup();
        resolve(null);
      }
    };

    video.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve(null);
    };
  });
}
