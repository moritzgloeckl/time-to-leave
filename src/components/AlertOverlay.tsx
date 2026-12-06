"use client";
import { useEffect } from "react";
import { BellRing, Footprints, TriangleAlert, X } from "lucide-react";
import { LineBadge } from "./LineBadge";
import { formatClock, formatCountdown, formatDuration, type DepartureOption } from "@/lib/timing";
import type { ReminderAlert } from "@/hooks/useReminder";
import { cn } from "@/lib/utils";

export function AlertOverlay({
  alert,
  liveOption,
  now,
  onDismiss,
  onOnMyWay,
}: {
  /** Called when the user confirms they're leaving (starts walk tracking). */
  onOnMyWay?: () => void;
  alert: ReminderAlert | null;
  /** Latest version of the reminded departure (alert.option is a snapshot). */
  liveOption: DepartureOption | undefined;
  now: number;
  onDismiss: () => void;
}) {
  const isToast = alert?.kind === "soon" || alert?.kind === "gone";

  useEffect(() => {
    if (!alert || !isToast) return;
    const t = setTimeout(onDismiss, 20_000);
    return () => clearTimeout(t);
  }, [alert, isToast, onDismiss]);

  if (!alert) return null;
  const option = liveOption ?? alert.option;

  if (isToast) {
    return (
      <div className="safe-top fixed inset-x-0 top-0 z-50 flex justify-center px-4" role="status" aria-live="assertive">
        <div
          className={cn(
            "mt-2 flex w-full max-w-md items-start gap-3 rounded-3xl border-2 bg-surface p-4 shadow-card",
            alert.kind === "soon" ? "border-soon" : "border-hurry",
          )}
        >
          {alert.kind === "soon" ? <BellRing className="mt-0.5 size-5 text-soon" /> : <TriangleAlert className="mt-0.5 size-5 text-hurry" />}
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{alert.title}</div>
            <div className="text-[14px] text-muted">{alert.body}</div>
          </div>
          <button type="button" onClick={onDismiss} aria-label="Schließen" className="rounded-full p-1 text-muted hover:text-text">
            <X className="size-5" />
          </button>
        </div>
      </div>
    );
  }

  const depIn = option ? (option.departureMs - now) / 1000 : null;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label={alert.title}
      className={cn(
        "fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center text-white",
        alert.kind === "go" ? "bg-[#15803d]" : "bg-[#b91c1c]",
      )}
    >
      <div className="breathe mb-6 flex size-24 items-center justify-center rounded-full bg-white/15">
        {alert.kind === "go" ? <Footprints className="size-12" /> : <TriangleAlert className="size-12" />}
      </div>
      <h2 className="text-[44px] font-bold leading-tight tracking-tight">{alert.title}</h2>
      {option && (
        <div className="mt-4 flex items-center gap-2 text-[18px]">
          <LineBadge name={option.leg.lineName} size="md" className="ring-2 ring-white/40" />
          <span className="font-semibold">{option.departure.towards || option.leg.towards}</span>
          <span className="opacity-80">· {formatClock(option.departureMs)}</span>
        </div>
      )}
      {depIn !== null && depIn > 0 && (
        <div className="mt-6">
          <div className="text-[13px] font-semibold uppercase tracking-wide opacity-75">Abfahrt in</div>
          <div className="tabular text-[56px] font-bold leading-none">{formatCountdown(depIn)}</div>
          <div className="mt-2 text-[15px] opacity-80">Dein Weg: {formatDuration(option!.leg.walkMinutes * 60)}</div>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          if (alert.kind === "go") onOnMyWay?.();
          onDismiss();
        }}
        className="mt-10 h-14 w-full max-w-xs rounded-2xl bg-white text-[17px] font-bold text-black transition active:scale-[0.98]"
      >
        {alert.kind === "go" ? "Ich bin unterwegs" : "Verstanden"}
      </button>
    </div>
  );
}
