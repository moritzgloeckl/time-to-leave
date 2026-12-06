import { Footprints, House, TrainFront } from "lucide-react";
import type { DepartureOption } from "@/lib/timing";
import { formatClock, formatCountdown, formatDuration } from "@/lib/timing";

/** Now → leave home → walk → stand on the platform → departure, drawn to scale. */
export function Timeline({ option, now }: { option: DepartureOption; now: number }) {
  const walkMs = option.leg.walkMinutes * 60_000;
  const leaveMs = Math.max(now, option.leaveAtMs);
  const arriveMs = leaveMs + walkMs;
  const total = Math.max(1, option.departureMs - now);
  const home = ((leaveMs - now) / total) * 100;
  const walk = (walkMs / total) * 100;
  const platform = Math.max(0, 100 - home - walk);
  const platformSec = Math.round((option.departureMs - arriveMs) / 1000);

  return (
    <div aria-hidden className="mt-5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
        <div style={{ width: `${home}%` }} className="h-full bg-surface-3" />
        <div style={{ width: `${walk}%` }} className="h-full bg-muted/60" />
        <div style={{ width: `${platform}%` }} className="h-full bg-go" />
      </div>
      <div className="mt-2.5 grid grid-cols-3 text-[12px] text-muted">
        <div className="flex items-center gap-1.5">
          <House className="size-3.5" />
          <span className="tabular">{option.leaveAtMs > now ? formatClock(option.leaveAtMs) : "jetzt"}</span>
        </div>
        <div className="flex items-center justify-center gap-1.5">
          <Footprints className="size-3.5" />
          <span className="tabular">{formatDuration(option.leg.walkMinutes * 60)}</span>
        </div>
        <div className="flex flex-col items-end">
          <span className="flex items-center gap-1.5">
            <TrainFront className="size-3.5" />
            <span className="tabular">{formatClock(option.departureMs)}</span>
          </span>
          <span className="tabular text-[11px] text-faint">
            {platformSec >= 15 ? `${platformSec >= 60 ? formatCountdown(Math.round(platformSec / 5) * 5) : `${Math.round(platformSec / 5) * 5} s`} warten` : "knapp"}
          </span>
        </div>
      </div>
    </div>
  );
}
