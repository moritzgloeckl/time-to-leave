import { lineStyle } from "@/lib/lines";
import { cn } from "@/lib/utils";

export function LineBadge({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = lineStyle(name);
  const radius = s.shape === "square" ? "rounded-[6px]" : s.shape === "rounded" ? "rounded-[9px]" : "rounded-full";
  const sizes = {
    sm: "h-6 min-w-6 px-1.5 text-[12px]",
    md: "h-8 min-w-8 px-2 text-[15px]",
    lg: "h-11 min-w-11 px-2.5 text-[20px]",
  };
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center font-bold leading-none tracking-tight", radius, sizes[size], className)}
      style={{ background: s.bg, color: s.fg }}
      aria-label={`Linie ${name}`}
    >
      {name}
    </span>
  );
}

/** One badge, or a compact stack for a card that merges several lines to the same place. */
export function LineBadges({ names }: { names: string[] }) {
  if (names.length <= 1) return <LineBadge name={names[0] ?? ""} size="md" />;
  return (
    <span className="grid w-[64px] shrink-0 grid-cols-2 gap-1" aria-label={`Linien ${names.join(", ")}`}>
      {names.slice(0, 4).map((n) => (
        <LineBadge key={n} name={n} size="sm" className="w-full px-0.5 text-[11px]" />
      ))}
    </span>
  );
}
