"use client";
import { Bell, BellRing, CalendarClock, Footprints, ShieldCheck, X } from "lucide-react";
import { Card, Button } from "./ui";
import { LineBadge, LineBadges } from "./LineBadge";
import { Timeline } from "./Timeline";
import { formatClock, formatCountdown, formatDuration, formatRelative, type DepartureOption } from "@/lib/timing";
import type { Leg } from "@/lib/types";
import type { ActiveReminder } from "@/lib/client/store";
import { cn } from "@/lib/utils";

const urgencyText = {
  relaxed: "text-relaxed",
  soon: "text-soon",
  ready: "text-ready",
  go: "text-go",
  hurry: "text-hurry",
} as const;

function BigCountdown({ option }: { option: DepartureOption }) {
  const s = option.secondsUntilLeave;
  let label = "Losgehen in";
  let value: React.ReactNode;
  if (option.urgency === "go") {
    label = "Es ist Zeit";
    value = "Jetzt los";
  } else if (option.urgency === "hurry") {
    label = "Nur wenn du dich beeilst";
    value = "Laufen!";
  } else if (s >= 3600) {
    label = "Losgehen um";
    value = formatClock(option.leaveAtMs);
  } else if (s >= 600) {
    value = (
      <>
        {Math.floor(s / 60)}
        <span className="ml-2 text-[0.42em] font-semibold tracking-normal">min</span>
      </>
    );
  } else {
    value = formatCountdown(s);
  }
  return (
    <div>
      <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div
        className={cn(
          "tabular mt-0.5 text-[64px] font-bold leading-none tracking-[-0.04em]",
          urgencyText[option.urgency],
          (option.urgency === "go" || option.urgency === "hurry") && "breathe",
        )}
        aria-live="off"
      >
        {value}
      </div>
    </div>
  );
}

export function HeroCard({
  legs,
  onClose,
  option,
  now,
  bufferSeconds,
  hasData,
  error,
  reminder,
  reminderOption,
  onRemind,
  onCancelReminder,
  nextOption,
  onFocusOption,
  onLeave,
}: {
  /** "I'm leaving now" – starts walk tracking for this departure. */
  onLeave: (option: DepartureOption) => void;
  /** The legs of the focused line (one line and direction, maybe several platforms). */
  legs: Leg[];
  /** Back to the overview of all lines. */
  onClose: () => void;
  option: DepartureOption | undefined;
  /** The departure after `option` (offered as a calmer alternative when you'd have to run). */
  nextOption?: DepartureOption;
  onFocusOption: (option: DepartureOption) => void;
  now: number;
  bufferSeconds: number;
  hasData: boolean;
  error: string | null;
  reminder: ActiveReminder | null;
  reminderOption: DepartureOption | undefined;
  onRemind: (option: DepartureOption) => void;
  onCancelReminder: () => void;
}) {
  const multiStation = new Set(legs.map((l) => l.stationName)).size > 1;
  const multiLine = new Set(legs.map((l) => l.lineName)).size > 1;
  const first = legs[0];
  const reminderHere = reminder && option && reminder.optionKey === option.key;

  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <LineBadges names={[...new Set(legs.map((l) => l.lineName))]} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[17px] font-semibold">→ {first.bundle || option?.departure.towards || first.towards}</div>
          <div className="truncate text-[13px] text-muted">
            ab {[...new Set(legs.map((l) => l.stationName))].join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zurück zu allen Linien"
          className="inline-flex size-10 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="mt-5">
        {!hasData ? (
          error ? (
            <div className="py-6">
              <div className="text-[22px] font-semibold">Wiener Linien nicht erreichbar</div>
              <p className="mt-1 text-[14px] text-muted">{error}. Neuer Versuch läuft automatisch…</p>
            </div>
          ) : (
            <div className="animate-pulse py-2">
              <div className="h-3.5 w-20 rounded bg-surface-2" />
              <div className="mt-3 h-14 w-44 rounded-xl bg-surface-2" />
              <div className="mt-4 h-4 w-56 rounded bg-surface-2" />
            </div>
          )
        ) : !option ? (
          <div className="py-6">
            <div className="text-[22px] font-semibold">Gerade keine Abfahrten</div>
            <p className="mt-1 text-[14px] text-muted">
              Nichts, das du noch erreichst. Vielleicht ist für heute Betriebsschluss.
            </p>
          </div>
        ) : (
          <>
            <BigCountdown option={option} />
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
              <span className="text-muted">
                Abfahrt um <span className="tabular font-semibold text-text">{formatClock(option.departureMs)}</span>
              </span>
              {multiLine && (
                <span className="inline-flex items-center gap-1.5 text-muted">
                  mit <LineBadge name={option.leg.lineName} size="sm" />
                </span>
              )}
              {multiStation && <span className="text-muted">ab {option.leg.stationName}</span>}
            </div>
            {option.urgency === "hurry" && (
              <p className="mt-1 text-[14px] font-medium text-hurry">
                Abfahrt in {formatDuration((option.departureMs - now) / 1000)} – dein Weg dauert {formatDuration(option.leg.walkMinutes * 60)}
                {now > option.latestLeaveMs ? ". Nur zu schaffen, wenn du zügig gehst." : "."}
              </p>
            )}
            {option.urgency === "hurry" && nextOption && (
              <button
                type="button"
                onClick={() => onFocusOption(nextOption)}
                className="mt-2 flex w-full items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-left text-[14px] transition hover:bg-surface-3"
              >
                <span className="text-muted">Oder entspannt:</span>
                <LineBadge name={nextOption.leg.lineName} size="sm" />
                <span className="tabular font-semibold">{formatClock(nextOption.departureMs)}</span>
                <span className="ml-auto text-muted">
                  los {nextOption.secondsUntilLeave > 0 ? `in ${formatRelative(nextOption.secondsUntilLeave)}` : "jetzt"}
                </span>
              </button>
            )}

            <Timeline option={option} now={now} />

            <div className="mt-4 flex items-start gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-[13px] text-muted">
              {option.departure.realtime ? (
                <ShieldCheck className="mt-px size-4 shrink-0 text-go" />
              ) : (
                <CalendarClock className="mt-px size-4 shrink-0 text-soon" />
              )}
              <span>
                {option.departure.realtime ? "Echtzeit." : "Nur Fahrplan – noch keine Echtzeit."} Du bist{" "}
                <b className="text-text">{formatDuration(bufferSeconds + option.riskSeconds)}</b> vorher dort
                {option.riskSeconds > 0 && (
                  <>
                    {" "}
                    ({formatDuration(bufferSeconds)} Puffer + {option.riskSeconds} s, falls sie früher abfährt
                    {option.riskSource === "learned" ? ", aus deinen Fahrten gelernt" : ""})
                  </>
                )}
                .
              </span>
            </div>

            <div className="mt-4">
              {reminderHere ? (
                <div className="flex items-center gap-3 rounded-2xl bg-go-bg px-4 py-3">
                  <BellRing className="size-5 shrink-0 text-go" />
                  <div className="min-w-0 flex-1 text-[14px]">
                    <div className="font-semibold text-text">Erinnerung aktiv</div>
                    <div className="text-muted">
                      {reminder.server ? "Mitteilung" : "App offen lassen"} um{" "}
                      <span className="tabular">{formatClock(Math.max(now, option.leaveAtMs))}</span>
                    </div>
                  </div>
                  <Button variant="ghost" className="h-9 px-3" onClick={onCancelReminder}>
                    Abbrechen
                  </Button>
                </div>
              ) : reminder && reminderOption ? (
                <div className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-[14px]">
                  <BellRing className="size-5 shrink-0 text-muted" />
                  <div className="flex-1 text-muted">
                    Erinnerung für die <span className="tabular font-semibold text-text">{formatClock(reminderOption.departureMs)}</span> gesetzt
                  </div>
                  <Button variant="ghost" className="h-9 px-3" onClick={() => onRemind(option)}>
                    Diese nehmen
                  </Button>
                </div>
              ) : (
                <Button variant="primary" className="h-12 w-full text-[16px]" onClick={() => onRemind(option)}>
                  <Bell className="size-5" />
                  Erinnere mich ans Losgehen
                </Button>
              )}
              <Button
                variant={option.secondsUntilLeave <= 180 ? "secondary" : "ghost"}
                className="mt-2 h-11 w-full text-[15px]"
                onClick={() => onLeave(option)}
              >
                <Footprints className="size-5" />
                Ich gehe jetzt los
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
