"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const emptySubscribe = () => () => {};

export function ThemeToggle({
  className,
  showLabel = false,
  fullWidth = false,
}: {
  className?: string;
  showLabel?: boolean;
  fullWidth?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isDark = mounted ? resolvedTheme === "dark" : true;

  if (showLabel) {
    return (
      <div
        role="group"
        aria-label="Theme selector"
        className={`grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-secondary p-0.5 ${
          fullWidth ? "w-full" : "inline-grid"
        } ${className ?? ""}`}
      >
        <button
          type="button"
          onClick={() => setTheme("dark")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            isDark
              ? "bg-surface text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
          aria-pressed={isDark}
        >
          <Moon className="h-3.5 w-3.5" />
          Dark
        </button>
        <button
          type="button"
          onClick={() => setTheme("light")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            !isDark
              ? "bg-surface text-foreground shadow-xs border border-border/80"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
          aria-pressed={!isDark}
        >
          <Sun className="h-3.5 w-3.5" />
          Light
        </button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
