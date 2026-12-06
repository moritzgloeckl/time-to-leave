"use client";
import { CalendarClock, ChevronRight } from "lucide-react";
import { LineBadges } from "./LineBadge";
import { formatClock, formatRelative, groupLineNames, type DepartureOption, type LineGroup } from "@/lib/timing";
import { cn } from "@/lib/utils";

/** One line from a start point: when to leave for its next departure, plus the ones after. */
export function LineCard({
  group,
  options,
  hasData,
  reminded,
  onSelect,
}: {
  group: LineGroup;
  options: DepartureOption[];
  hasData: boolean;
  reminded: boolean;
  onSelect: () => void;
}) {
  const first = group.legs[0];
  // In the overview, a train you could only catch by running isn't useful – show the next calm one.
  const reachable = options.filter((o) => o.urgency !== "hurry");
  const next = reachable[0] ?? options[0];
  const stations = [...new Set(group.legs.map((l) => l.stationName))].join(" · ");
  const names = groupLineNames(group.legs);
  const multiLine = names.length > 1;
  // A bus before the relaxed one that you can still make if you hurry – say so instead of hiding it.
  const tight = options.find((o) => o.urgency === "hurry" && (!next || o.departureMs < next.departureMs) && o !== next);
  // Next few departures; with several lines, say which line each one is.
  const times = [
    ...new Set(reachable.map((o) => (multiLine ? `${formatClock(o.departureMs)} ${o.leg.lineName}` : formatClock(o.departureMs)))),
  ].slice(0, multiLine ? 2 : 3);
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "flex w-full items-center gap-3 rounded-3xl border bg-surface p-3.5 text-left shadow-card transition active:scale-[0.99]",
          reminded ? "border-go" : "border-line",
        )}
      >
        <LineBadges names={names} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">→ {group.bundle || next?.departure.towards || first.towards}</div>
          <div className="truncate text-[12px] text-muted">ab {stations}</div>
          {reachable.length > 0 && (
            <div className="tabular mt-0.5 truncate text-[12px] text-muted">
              {times.join(" · ")}
              {!next.departure.realtime && <CalendarClock className="ml-1 inline size-3 align-[-1px] text-faint" aria-label="Nur Fahrplan" />}
            </div>
          )}
          {tight && (
            <div className="tabular mt-0.5 truncate text-[12px] font-semibold text-hurry">
              Beeilen: {formatClock(tight.departureMs)}
              {multiLine ? ` ${tight.leg.lineName}` : ""}
            </div>
          )}
        </div>
        {next ? (
          <LeaveBox option={next} />
        ) : (
          <span className="text-[13px] text-faint">{hasData ? "Keine Abfahrten" : "…"}</span>
        )}
        <ChevronRight className="-mr-1 size-4 shrink-0 text-faint" />
      </button>
    </li>
  );
}

/** The answer to "when do I have to leave?", big enough to read at a glance. */
function LeaveBox({ option }: { option: DepartureOption }) {
  const s = option.secondsUntilLeave;
  const { label, value, cls } =
    option.urgency === "hurry"
      ? { label: "Nur mit", value: "Laufen", cls: "bg-hurry-bg text-hurry" }
      : option.urgency === "go"
        ? { label: "Losgehen", value: "jetzt", cls: "bg-go-bg text-go" }
        : option.urgency === "ready" || option.urgency === "soon"
          ? { label: "Los in", value: formatRelative(s), cls: "bg-soon-bg text-soon" }
          : s > 3600
            ? { label: "Los um", value: formatClock(option.leaveAtMs), cls: "bg-surface-2 text-text" }
            : { label: "Los in", value: formatRelative(s), cls: "bg-surface-2 text-text" };
  return (
    <div className={cn("min-w-[76px] shrink-0 rounded-2xl px-3 py-1.5 text-right", cls)}>
      <div className="text-[11px] font-semibold uppercase tracking-wide opacity-75">{label}</div>
      <div className="tabular whitespace-nowrap text-[20px] font-bold leading-tight">{value}</div>
    </div>
  );
}
