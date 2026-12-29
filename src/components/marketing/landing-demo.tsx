"use client";

import { useEffect, useState } from "react";
import { Layers, LayoutPanelTop, Maximize2, Play, Pause, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RecordingLayout } from "@/types";

const DEMO_LINES = [
  "Hey everyone, welcome back to the channel.",
  "Keeping your script close to the camera lens changes everything.",
  "Your eye contact stays natural, your pacing stays calm,",
  "and every single take feels like a conversation.",
];

export function LandingDemo() {
  const [layout, setLayout] = useState<RecordingLayout>("overlay");
  const [playing, setPlaying] = useState(true);
  const [activeLine, setActiveLine] = useState(1);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setActiveLine((prev) => (prev + 1) % DEMO_LINES.length);
    }, 2400);
    return () => clearInterval(id);
  }, [playing]);

  return (
    <div className="rounded-2xl border border-border bg-surface p-3 sm:p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "overlay" as const, label: "Lens Overlay", icon: Layers },
            { id: "below" as const, label: "Script Below", icon: LayoutPanelTop },
            { id: "teleprompter" as const, label: "Prompter-First", icon: Maximize2 },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLayout(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  layout === tab.id
                    ? "border-accent/50 bg-accent/15 text-foreground"
                    : "border-border bg-surface-secondary/50 text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-secondary px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-border-strong cursor-pointer"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "Pause Demo" : "Resume Demo"}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-error/30 bg-error/10 px-2.5 py-1 text-[11px] font-medium text-error">
            <span className={cn("h-1.5 w-1.5 rounded-full bg-error", playing && "animate-pulse-rec")} />
            REC 00:18
          </span>
        </div>
      </div>

      {/* Simulated phone/studio viewport */}
      <div className="relative mx-auto aspect-[4/5] w-full max-w-sm overflow-hidden rounded-xl border border-border-strong bg-[#09090B] sm:aspect-[16/10] sm:max-w-none">
        {/* Subtle camera lens marker */}
        <div className="absolute left-1/2 top-2.5 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-black/70 px-2.5 py-1 text-[10px] whitespace-nowrap text-zinc-400 backdrop-blur-sm">
          <span className="h-2 w-2 rounded-full bg-zinc-600 ring-2 ring-zinc-800" />
          Front Camera Lens
        </div>

        {/* Simulated studio backdrop */}
        <div
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center bg-[#111115]",
            layout === "below" && "bottom-[42%] sm:bottom-[38%]",
            layout === "teleprompter" && "opacity-15"
          )}
        >
          <div className="flex flex-col items-center gap-2 text-zinc-600">
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900">
              <Video className="h-6 w-6 sm:h-7 sm:w-7 text-zinc-500" />
            </div>
            <span className="text-[11px] sm:text-xs tracking-wide uppercase">Live Camera Feed</span>
          </div>
        </div>

        {/* Script surface positioned according to selected layout */}
        <div
          className={cn(
            "absolute z-10 transition-all duration-300",
            layout === "overlay" &&
              "left-1/2 top-11 w-[92%] sm:w-[82%] max-w-xl -translate-x-1/2 rounded-xl border border-white/10 bg-black/70 px-4 py-3.5 sm:px-5 sm:py-4 backdrop-blur-md",
            layout === "below" &&
              "inset-x-0 bottom-0 h-[42%] sm:h-[38%] overflow-y-auto border-t border-border-strong bg-[#0D0D10] px-4 py-3.5 sm:px-6 sm:py-4",
            layout === "teleprompter" &&
              "inset-0 flex flex-col justify-center bg-[#09090B]/92 px-5 sm:px-14"
          )}
        >
          <div className="mx-auto max-w-xl space-y-2 sm:space-y-2.5">
            {DEMO_LINES.map((line, i) => {
              const isActive = i === activeLine;
              return (
                <button
                  key={line}
                  type="button"
                  onClick={() => setActiveLine(i)}
                  className={cn(
                    "block w-full text-left transition-all cursor-pointer",
                    layout === "teleprompter"
                      ? "text-base sm:text-2xl leading-snug"
                      : "text-xs sm:text-base leading-relaxed",
                    isActive
                      ? "font-medium text-white border-l-2 border-accent pl-3"
                      : "text-zinc-500 pl-3 hover:text-zinc-300"
                  )}
                >
                  {line}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minimal bottom control bar */}
        <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 sm:gap-3 whitespace-nowrap rounded-full border border-white/10 bg-black/75 px-3 sm:px-4 py-1.5 backdrop-blur-md">
          <span className="text-[10px] sm:text-[11px] text-zinc-400">Speed 38</span>
          <span className="h-3 w-px bg-white/15" />
          <span className="text-[10px] sm:text-[11px] text-zinc-400">1080p · 30fps</span>
          <span className="hidden h-3 w-px bg-white/15 sm:inline-block" />
          <span className="hidden text-[11px] font-medium text-accent sm:inline-block">
            Tap any line
          </span>
        </div>
      </div>
    </div>
  );
}
