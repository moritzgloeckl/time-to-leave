import { CalendarClock } from "lucide-react";
import { LineBadge } from "./LineBadge";
import { formatClock, formatRelative, type DepartureOption } from "@/lib/timing";
import { cn } from "@/lib/utils";

export function UrgencyChip({ option }: { option: DepartureOption }) {
  const s = option.secondsUntilLeave;
  const { label, cls } =
    option.urgency === "hurry"
      ? { label: "Laufen!", cls: "bg-hurry-bg text-hurry" }
      : option.urgency === "go"
        ? { label: "Jetzt los", cls: "bg-go-bg text-go" }
        : option.urgency === "ready" || option.urgency === "soon"
          ? { label: `Los in ${formatRelative(s)}`, cls: "bg-soon-bg text-soon" }
          : s > 3600
            ? { label: `Los um ${formatClock(option.leaveAtMs)}`, cls: "bg-surface-2 text-muted" }
            : { label: `Los in ${formatRelative(s)}`, cls: "bg-surface-2 text-muted" };
  return <span className={cn("tabular whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold", cls)}>{label}</span>;
}

export function DepartureRow({
  option,
  selected,
  showStation,
  compact = false,
  showSeconds = false,
  showLine = false,
  onSelect,
}: {
  option: DepartureOption;
  selected: boolean;
  showStation: boolean;
  /** All rows are the same line: lead with the time, only mention what differs. */
  compact?: boolean;
  /** Several departures in the same minute: tell them apart. */
  showSeconds?: boolean;
  /** A merged card with several lines: show which line each departure is. */
  showLine?: boolean;
  onSelect: () => void;
}) {
  if (compact) {
    const towards = option.departure.towards;
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const otherTowards = towards && !showLine && !same(towards, option.leg.towards) ? towards : null;
    const details = [
      otherTowards && `→ ${otherTowards}`,
      showStation && option.leg.stationName,
    ].filter(Boolean);
    return (
      <li>
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className={cn(
            "flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition",
            selected ? "bg-surface-2 ring-1 ring-line" : "hover:bg-surface-2/60",
          )}
        >
          {showLine && <LineBadge name={option.leg.lineName} size="sm" />}
          <span className="tabular w-[64px] whitespace-nowrap text-[17px] font-semibold">
            {formatClock(option.departureMs)}
            {showSeconds && (
              <span className="text-[12px] font-medium text-muted">
                :{String(new Date(option.departureMs).getSeconds()).padStart(2, "0")}
              </span>
            )}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-muted">
            {!option.departure.realtime && (
              <span className="inline-flex items-center gap-1 text-faint" title="Nur Fahrplan – keine Echtzeitdaten">
                <CalendarClock className="size-3" /> Fahrplan
              </span>
            )}
            {details.length > 0 && <span className="truncate">{details.join(" · ")}</span>}
          </span>
          <UrgencyChip option={option} />
        </button>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition",
          selected ? "bg-surface-2 ring-1 ring-line" : "hover:bg-surface-2/60",
        )}
      >
        <LineBadge name={option.leg.lineName} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{option.departure.towards || option.leg.towards}</div>
          <div className="flex items-center gap-1.5 text-[12px] text-muted">
            <span className="tabular font-semibold text-text">{formatClock(option.departureMs)}</span>
            {!option.departure.realtime && (
              <span className="inline-flex items-center gap-1 text-faint" title="Nur Fahrplan – keine Echtzeitdaten">
                <CalendarClock className="size-3" /> Fahrplan
              </span>
            )}
            {showStation && <span className="truncate">· {option.leg.stationName}</span>}
          </div>
        </div>
        <UrgencyChip option={option} />
      </button>
    </li>
  );
}
