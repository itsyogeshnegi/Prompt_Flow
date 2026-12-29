import { cn } from "@/lib/utils";

export function Logo({
  className,
  showWordmark = true,
  size = "default",
}: {
  className?: string;
  showWordmark?: boolean;
  size?: "sm" | "default" | "lg";
}) {
  const iconSize = size === "lg" ? "h-10 w-10" : size === "sm" ? "h-7 w-7" : "h-8 w-8";
  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <img
        src="/icons/icon.svg"
        alt="PromptFlow"
        className={cn(
          iconSize,
          "shrink-0 rounded-[9px] object-contain ring-1 ring-white/10"
        )}
      />
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          PromptFlow
        </span>
      )}
    </span>
  );
}
