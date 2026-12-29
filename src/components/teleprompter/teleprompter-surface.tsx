"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, forwardRef } from "react";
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
  onVoiceStatusChange?: (status: "idle" | "listening" | "unsupported" | "error", detail?: string) => void;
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

export const TeleprompterSurface = forwardRef<TeleprompterSurfaceHandle, TeleprompterSurfaceProps>(
  function TeleprompterSurface(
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
    const containerRef = useRef<HTMLDivElement | null>(null);
    const wordRefs = useRef<Array<HTMLSpanElement | null>>([]);
    const scrollFloatRef = useRef(0);
    const userInteractingRef = useRef(false);
    const interactTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastTsRef = useRef<number | null>(null);
    const targetVoiceScrollRef = useRef<number | null>(null);
    const wordIndexRef = useRef(0);
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const endedRef = useRef(false);

    // Split text into paragraphs and tokenized words so voice tracking can scroll smoothly to exact words
    const parsedParagraphs = useMemo(() => {
      const normalized = (text || "").replace(/\r\n/g, "\n").trim();
      if (!normalized) return [];
      const rawParas = normalized.split(/\n{1,}/);
      let globalWordCounter = 0;
      return rawParas.map((para) => {
        const tokens = para.trim().split(/\s+/).filter(Boolean);
        return tokens.map((token) => ({
          raw: token,
          normalized: tokenizeForMatching(token)[0] || "",
          index: globalWordCounter++,
        }));
      });
    }, [text]);

    const normalizedWords = useMemo(() => {
      const flat: string[] = [];
      for (const para of parsedParagraphs) {
        for (const w of para) flat.push(w.normalized);
      }
      return flat;
    }, [parsedParagraphs]);

    useImperativeHandle(ref, () => ({
      restart() {
        const el = containerRef.current;
        if (el) {
          el.scrollTop = 0;
          scrollFloatRef.current = 0;
        }
        wordIndexRef.current = 0;
        targetVoiceScrollRef.current = null;
        endedRef.current = false;
      },
      scrollBy(delta: number) {
        const el = containerRef.current;
        if (!el) return;
        const next = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + delta));
        el.scrollTop = next;
        scrollFloatRef.current = next;
        endedRef.current = false;
      },
      getScrollRatio() {
        const el = containerRef.current;
        if (!el || el.scrollHeight <= el.clientHeight) return 0;
        return Math.min(1, Math.max(0, el.scrollTop / (el.scrollHeight - el.clientHeight)));
      },
    }));

    // Handle manual scroll pause grace so user always wins touch/wheel scrolling
    const markUserScroll = useCallback(() => {
      const el = containerRef.current;
      if (el) {
        scrollFloatRef.current = el.scrollTop;
        targetVoiceScrollRef.current = null;
        endedRef.current = false;
      }
      userInteractingRef.current = true;
      if (interactTimeoutRef.current) clearTimeout(interactTimeoutRef.current);
      interactTimeoutRef.current = setTimeout(() => {
        userInteractingRef.current = false;
        lastTsRef.current = null;
      }, 650);
    }, []);

    // Smooth requestAnimationFrame scrolling loop
    useEffect(() => {
      const step = (ts: number) => {
        const el = containerRef.current;
        if (el && !userInteractingRef.current) {
          if (lastTsRef.current === null) lastTsRef.current = ts;
          const dt = Math.min(0.1, Math.max(0, (ts - lastTsRef.current) / 1000));
          lastTsRef.current = ts;

          const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);

          // Voice tracking interpolation takes gentle precedence when enabled
          if (voiceScrollEnabled && targetVoiceScrollRef.current !== null) {
            const target = Math.max(0, Math.min(maxScroll, targetVoiceScrollRef.current));
            const diff = target - scrollFloatRef.current;
            if (Math.abs(diff) > 0.6) {
              scrollFloatRef.current += diff * Math.min(1, dt * 4.5);
              el.scrollTop = scrollFloatRef.current;
            }
          } else if (isPlaying) {
            const pxPerSec = mapSpeedToPixelsPerSecond(speed);
            scrollFloatRef.current = Math.min(maxScroll, scrollFloatRef.current + pxPerSec * dt);
            el.scrollTop = scrollFloatRef.current;

            if (maxScroll > 0 && scrollFloatRef.current >= maxScroll - 1 && !endedRef.current) {
              endedRef.current = true;
              onReachEnd?.();
            }
          }
        }
        rafRef.current = requestAnimationFrame(step);
      };

      if (isPlaying || voiceScrollEnabled) {
        lastTsRef.current = null;
        if (containerRef.current) {
          scrollFloatRef.current = containerRef.current.scrollTop;
        }
        rafRef.current = requestAnimationFrame(step);
      }

      return () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      };
    }, [isPlaying, speed, voiceScrollEnabled, onReachEnd]);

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
          const containerEl = containerRef.current;
          if (wordEl && containerEl) {
            const containerRect = containerEl.getBoundingClientRect();
            const wordRect = wordEl.getBoundingClientRect();
            const focusOffset = overlayMode ? containerRect.height * 0.3 : containerRect.height * 0.34;
            const desiredScroll = containerEl.scrollTop + (wordRect.top - containerRect.top) - focusOffset;
            targetVoiceScrollRef.current = Math.max(0, desiredScroll);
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

    // Cleanup interaction timer
    useEffect(() => {
      return () => {
        if (interactTimeoutRef.current) clearTimeout(interactTimeoutRef.current);
      };
    }, []);

    return (
      <div className={cn("relative h-full w-full overflow-hidden", className)}>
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

        {/* Scrollable text track */}
        <div
          ref={containerRef}
          onWheel={markUserScroll}
          onTouchStart={markUserScroll}
          onTouchMove={markUserScroll}
          className={cn(
            "h-full w-full overflow-y-auto overscroll-contain px-5 sm:px-10 no-scrollbar",
            paddingTopClass ?? (overlayMode ? "pt-[18%] pb-[65%]" : "pt-[30vh] pb-[65vh]")
          )}
          style={{ WebkitOverflowScrolling: "touch" }}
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
            {parsedParagraphs.length === 0 ? (
              <p className={cn("opacity-60", lightSurface ? "text-zinc-600" : "text-zinc-400")}>
                Add script text to start prompting…
              </p>
            ) : (
              parsedParagraphs.map((para, pIdx) => (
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
            )}
          </div>
        </div>
      </div>
    );
  }
);
