"use client";

import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
import type { TextAlignMode } from "@/types";
import {
  findBestScriptWordIndex,
  getSpeechRecognitionConstructor,
  tokenizeForMatching,
  type SpeechRecognitionLike,
} from "@/lib/teleprompter/voice-tracker";

export interface TeleprompterSurfaceHandle {
  restart: () => void;
  scrollBy: (delta: number) => void;
  getScrollRatio: () => number;
}

export interface TeleprompterSurfaceProps {
  text: string;
  isPlaying: boolean;
  speed: number; // 1 - 100
  fontSize: number; // px
  lineSpacing: number;
  textWidth: number; // %
  textAlign: TextAlignMode;
  mirrorMode: boolean;
  highlightLine: boolean;
  voiceScrollEnabled?: boolean;
  onVoiceStatusChange?: (
    status: "idle" | "listening" | "unsupported" | "error",
    detail?: string
  ) => void;
  onReachEnd?: () => void;
  className?: string;
  overlayMode?: boolean;
  lightSurface?: boolean;
  paddingTopClass?: string;
}

function mapSpeedToPixelsPerSecond(speed: number): number {
  const clamped = Math.max(1, Math.min(100, speed));
  // 1 -> ~12px/s, 38 -> ~58px/s, 100 -> ~220px/s (smooth exponential curve)
  return 10 + Math.pow(clamped / 100, 1.45) * 210;
}

/**
 * Memoized plain-paragraph view used whenever Voice Tracking is disabled.
 * Cuts DOM node count by ~90% on long scripts compared to per-word <span> elements.
 */
const PlainParagraphs = memo(function PlainParagraphs({
  paragraphs,
  lightSurface,
}: {
  paragraphs: string[];
  lightSurface: boolean;
}) {
  return (
    <>
      {paragraphs.map((para, idx) => (
        <p
          key={idx}
          className={cn(
            "mb-[0.85em] font-medium tracking-[-0.015em]",
            lightSurface ? "text-zinc-950" : "text-zinc-50"
          )}
        >
          {para}
        </p>
      ))}
    </>
  );
});

/**
 * Locked 60fps/120fps GPU-composited teleprompter surface.
 * Uses translate3d(0, -y, 0) on a promoted layer instead of mutating scrollTop
 * every animation frame, while preserving responsive touch & mouse-wheel scrubbing.
 */
export const TeleprompterSurface = forwardRef<
  TeleprompterSurfaceHandle,
  TeleprompterSurfaceProps
>(function TeleprompterSurface(
  {
    text,
    isPlaying,
    speed,
    fontSize,
    lineSpacing,
    textWidth,
    textAlign,
    mirrorMode,
    highlightLine,
    voiceScrollEnabled = false,
    onVoiceStatusChange,
    onReachEnd,
    className,
    overlayMode = false,
    lightSurface = false,
    paddingTopClass,
  },
  ref
) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const offsetRef = useRef(0);
  const maxScrollRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const targetVoiceOffsetRef = useRef<number | null>(null);
  const wordIndexRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endedRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartOffsetRef = useRef(0);

  // Split text into clean paragraphs (always cheap)
  const rawParagraphs = useMemo(() => {
    const normalized = (text || "").replace(/\r\n/g, "\n").trim();
    if (!normalized) return [];
    return normalized
      .split(/\n{1,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [text]);

  // Only allocate per-word tokens & spans when Voice Tracking is actually enabled
  const parsedVoiceParagraphs = useMemo(() => {
    if (!voiceScrollEnabled) return [];
    let globalWordCounter = 0;
    return rawParagraphs.map((para) =>
      para
        .split(/\s+/)
        .filter(Boolean)
        .map((token) => ({
          raw: token,
          normalized: tokenizeForMatching(token)[0] || "",
          index: globalWordCounter++,
        }))
    );
  }, [rawParagraphs, voiceScrollEnabled]);

  const normalizedWords = useMemo(() => {
    if (!voiceScrollEnabled) return [];
    const flat: string[] = [];
    for (const para of parsedVoiceParagraphs) {
      for (const w of para) flat.push(w.normalized);
    }
    return flat;
  }, [parsedVoiceParagraphs, voiceScrollEnabled]);

  const applyTransform = useCallback((y: number) => {
    const track = trackRef.current;
    if (!track) return;
    track.style.transform = `translate3d(0, ${-y.toFixed(2)}px, 0)`;
  }, []);

  const recomputeBounds = useCallback(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    maxScrollRef.current = Math.max(0, track.scrollHeight - viewport.clientHeight);
    if (offsetRef.current > maxScrollRef.current) {
      offsetRef.current = maxScrollRef.current;
      applyTransform(offsetRef.current);
    }
  }, [applyTransform]);

  useEffect(() => {
    recomputeBounds();
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track || typeof ResizeObserver === "undefined") return;

    const ro = new ResizeObserver(recomputeBounds);
    ro.observe(viewport);
    ro.observe(track);
    return () => ro.disconnect();
  }, [recomputeBounds, rawParagraphs, fontSize, lineSpacing, textWidth, voiceScrollEnabled]);

  const setOffsetClamped = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(maxScrollRef.current, next));
      offsetRef.current = clamped;
      applyTransform(clamped);
      if (clamped < maxScrollRef.current - 2) {
        endedRef.current = false;
      }
    },
    [applyTransform]
  );

  useImperativeHandle(ref, () => ({
    restart() {
      offsetRef.current = 0;
      applyTransform(0);
      wordIndexRef.current = 0;
      targetVoiceOffsetRef.current = null;
      endedRef.current = false;
    },
    scrollBy(delta: number) {
      targetVoiceOffsetRef.current = null;
      setOffsetClamped(offsetRef.current + delta);
    },
    getScrollRatio() {
      if (maxScrollRef.current <= 0) return 0;
      return Math.min(1, Math.max(0, offsetRef.current / maxScrollRef.current));
    },
  }));

  // Direct wheel & touch scrubbing without layout thrashing
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      targetVoiceOffsetRef.current = null;
      setOffsetClamped(offsetRef.current + e.deltaY);
    },
    [setOffsetClamped]
  );

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    targetVoiceOffsetRef.current = null;
    touchStartYRef.current = e.touches[0].clientY;
    touchStartOffsetRef.current = offsetRef.current;
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (touchStartYRef.current === null || e.touches.length !== 1) return;
      const dy = touchStartYRef.current - e.touches[0].clientY;
      setOffsetClamped(touchStartOffsetRef.current + dy);
    },
    [setOffsetClamped]
  );

  const handleTouchEnd = useCallback(() => {
    touchStartYRef.current = null;
    lastTsRef.current = null;
  }, []);

  // Locked 60fps/120fps requestAnimationFrame loop driving GPU translate3d
  useEffect(() => {
    if (!isPlaying && !voiceScrollEnabled) return;

    const step = (ts: number) => {
      if (touchStartYRef.current === null) {
        if (lastTsRef.current === null) lastTsRef.current = ts;
        const dt = Math.min(0.08, Math.max(0, (ts - lastTsRef.current) / 1000));
        lastTsRef.current = ts;

        const maxScroll = maxScrollRef.current;

        if (voiceScrollEnabled && targetVoiceOffsetRef.current !== null) {
          const target = Math.max(0, Math.min(maxScroll, targetVoiceOffsetRef.current));
          const diff = target - offsetRef.current;
          if (Math.abs(diff) > 0.4) {
            offsetRef.current += diff * Math.min(1, dt * 5.0);
            applyTransform(offsetRef.current);
          }
        } else if (isPlaying) {
          const pxPerSec = mapSpeedToPixelsPerSecond(speed);
          const next = Math.min(maxScroll, offsetRef.current + pxPerSec * dt);
          if (next !== offsetRef.current) {
            offsetRef.current = next;
            applyTransform(next);
          }
          if (maxScroll > 0 && offsetRef.current >= maxScroll - 0.5 && !endedRef.current) {
            endedRef.current = true;
            onReachEnd?.();
          }
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };

    lastTsRef.current = null;
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, speed, voiceScrollEnabled, onReachEnd, applyTransform]);

  // Optional Web Speech API voice tracking
  useEffect(() => {
    if (!voiceScrollEnabled || !isPlaying) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (voiceScrollEnabled && !isPlaying) {
        onVoiceStatusChange?.("idle");
      }
      return;
    }

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      onVoiceStatusChange?.(
        "unsupported",
        "Speech recognition isn't available in this browser. Falling back to speed scrolling."
      );
      return;
    }

    let active = true;
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      if (!active) return;
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += ` ${event.results[i][0]?.transcript || ""}`;
      }
      const matchedIdx = findBestScriptWordIndex(
        normalizedWords,
        transcript,
        wordIndexRef.current
      );
      if (matchedIdx !== null) {
        wordIndexRef.current = matchedIdx;
        const wordEl = wordRefs.current[matchedIdx];
        const viewportEl = viewportRef.current;
        if (wordEl && viewportEl) {
          const focusOffset = overlayMode
            ? viewportEl.clientHeight * 0.3
            : viewportEl.clientHeight * 0.34;
          targetVoiceOffsetRef.current = Math.max(0, wordEl.offsetTop - focusOffset);
        }
      }
    };

    recognition.onerror = (event) => {
      if (!active) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        onVoiceStatusChange?.(
          "error",
          "Microphone speech permission denied. Using standard speed scrolling."
        );
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        onVoiceStatusChange?.("error", `Voice tracking paused (${event.error}).`);
      }
    };

    recognition.onend = () => {
      if (!active || !isPlaying || !voiceScrollEnabled) return;
      try {
        recognition.start();
      } catch {
        // ignore restart collision
      }
    };

    try {
      recognition.start();
      onVoiceStatusChange?.("listening");
    } catch {
      onVoiceStatusChange?.("error", "Could not start voice tracking. Using speed scrolling.");
    }

    return () => {
      active = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, [voiceScrollEnabled, isPlaying, normalizedWords, onVoiceStatusChange, overlayMode]);

  return (
    <div
      ref={viewportRef}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={cn(
        "relative h-full w-full overflow-hidden touch-none select-none",
        className
      )}
    >
      {/* Reading eye-line highlight guide */}
      {highlightLine && (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 z-10 border-y transition-all",
            overlayMode ? "top-[24%]" : "top-[30%]",
            lightSurface
              ? "border-accent/40 bg-accent/[0.07]"
              : "border-accent/40 bg-accent/[0.09]"
          )}
          style={{ height: `${Math.round(fontSize * lineSpacing * 1.15)}px` }}
        >
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-accent/80" />
        </div>
      )}

      {/* GPU-promoted translate3d track */}
      <div
        ref={trackRef}
        className={cn(
          "relative w-full px-5 sm:px-10",
          paddingTopClass ?? (overlayMode ? "pt-[18%] pb-[65%]" : "pt-[30vh] pb-[65vh]")
        )}
        style={{
          transform: "translate3d(0, 0, 0)",
          willChange: isPlaying || voiceScrollEnabled ? "transform" : "auto",
          contain: "layout style",
        }}
      >
        <div
          className={cn("mx-auto transition-[max-width]", mirrorMode && "teleprompter-mirror")}
          style={{
            maxWidth: `${textWidth}%`,
            fontSize: `${fontSize}px`,
            lineHeight: lineSpacing,
            textAlign,
          }}
        >
          {rawParagraphs.length === 0 ? (
            <p className={cn("opacity-60", lightSurface ? "text-zinc-600" : "text-zinc-400")}>
              Add script text to start prompting…
            </p>
          ) : voiceScrollEnabled ? (
            parsedVoiceParagraphs.map((para, pIdx) => (
              <p
                key={pIdx}
                className={cn(
                  "mb-[0.85em] font-medium tracking-[-0.015em]",
                  lightSurface ? "text-zinc-950" : "text-zinc-50"
                )}
              >
                {para.map((word) => (
                  <span
                    key={word.index}
                    ref={(el) => {
                      wordRefs.current[word.index] = el;
                    }}
                  >
                    {word.raw}{" "}
                  </span>
                ))}
              </p>
            ))
          ) : (
            <PlainParagraphs paragraphs={rawParagraphs} lightSurface={lightSurface} />
          )}
        </div>
      </div>
    </div>
  );
});
