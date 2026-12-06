"use client";
import { RefreshCw, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";

export function LiveStatus({
  now,
  updatedAt,
  error,
  loading,
  onRefresh,
}: {
  now: number;
  updatedAt: number | null;
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const age = updatedAt && now ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;
  const stale = age !== null && age > 75;
  const state = error ? "error" : stale ? "stale" : updatedAt ? "live" : "loading";
  const since = updatedAt ? new Date(updatedAt).toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" }) : null;
  const label =
    state === "error"
      ? since
        ? `${error === "Du bist offline" ? "Offline · " : ""}Stand ${since}`
        : error
      : state === "loading"
        ? "Verbinde…"
        : age! < 5
          ? "Live"
          : age! < 60
            ? `Live · ${age}s`
            : `vor ${Math.floor(age! / 60)} min`;
  return (
    <button
      type="button"
      onClick={onRefresh}
      aria-label={`Datenstatus: ${label}. Tippen zum Aktualisieren.`}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-semibold transition active:scale-95",
        state === "live" && "bg-go-bg text-go",
        state === "stale" && "bg-soon-bg text-soon",
        state === "error" && "bg-hurry-bg text-hurry",
        state === "loading" && "bg-surface-2 text-muted",
      )}
    >
      {state === "error" ? (
        <WifiOff className="size-3.5" />
      ) : loading ? (
        <RefreshCw className="size-3.5 animate-spin" />
      ) : (
        <span className="relative flex size-2">
          {state === "live" && <span className="live-ping absolute inline-flex size-full rounded-full bg-current" />}
          <span className="relative inline-flex size-2 rounded-full bg-current" />
        </span>
      )}
      <span className="max-w-40 truncate">{label}</span>
    </button>
  );
}
