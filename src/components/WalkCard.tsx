"use client";
import { Footprints, MapPinCheck, Ruler, Timer, TrainFront, X } from "lucide-react";
import { Button, Card } from "./ui";
import { LineBadge } from "./LineBadge";
import { formatClock, formatCountdown, formatDuration } from "@/lib/timing";
import type { WalkSession } from "@/lib/client/store";
import type { WalkResult, WalkSuggestion } from "@/hooks/useWalk";
import { cn } from "@/lib/utils";

export function WalkCard({
  session,
  now,
  onArrive,
  onCancel,
  onLeft,
  onMissed,
}: {
  session: WalkSession;
  now: number;
  onArrive: () => void;
  onCancel: () => void;
  /** "It's leaving now" – the user saw it depart. */
  onLeft: () => void;
  /** "I missed it" – it was already gone. */
  onMissed: () => void;
}) {
  const depIn = (session.departureMs - now) / 1000;
  const header = (
    <div className="flex items-center gap-2 text-[15px]">
      <LineBadge name={session.lineName} size="sm" />
      <span className="min-w-0 flex-1 truncate font-semibold">{session.towards}</span>
      <span className="tabular text-muted">{formatClock(session.departureMs)}</span>
      <button type="button" aria-label="Tracking beenden" onClick={onCancel} className="rounded-full p-1 text-faint hover:text-text">
        <X className="size-4" />
      </button>
    </div>
  );

  if (!session.arrivedAt) {
    const walked = (now - session.leftAt) / 1000;
    const expectedArrive = session.leftAt + session.plannedWalkSec * 1000;
    const slack = (session.departureMs - expectedArrive) / 1000;
    return (
      <Card className="p-5">
        {header}
        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">Abfahrt in</div>
            <div className={cn("tabular text-[56px] font-bold leading-none tracking-[-0.04em]", slack < 15 ? "text-hurry" : "text-text")}>
              {formatCountdown(depIn)}
            </div>
          </div>
          <div className="pb-1 text-right text-[13px] text-muted">
            <div className="flex items-center justify-end gap-1.5">
              <Footprints className="size-3.5" /> <span className="tabular">{formatCountdown(walked)}</span>
            </div>
            <div>von {formatDuration(session.plannedWalkSec)} geplant</div>
          </div>
        </div>
        <p className={cn("mt-3 text-[14px]", slack < 15 ? "font-medium text-hurry" : "text-muted")}>
          {slack >= 15
            ? `In deinem üblichen Tempo bist du etwa ${formatDuration(Math.round(slack / 5) * 5)} vorher am Bahnsteig.`
            : slack >= -30
              ? "Das wird knapp – geh etwas schneller."
              : "In deinem üblichen Tempo verpasst du sie."}
        </p>
        <Button variant="primary" className="mt-4 h-14 w-full bg-go text-[17px]" onClick={onArrive}>
          <MapPinCheck className="size-5" /> Ich bin am Bahnsteig
        </Button>
        <div className="mt-2 flex items-center justify-between text-[12px] text-faint">
          <span>Misst deine echte Gehzeit.</span>
          <button type="button" onClick={onMissed} className="font-semibold text-hurry underline-offset-2 hover:underline">
            Schon weg
          </button>
        </div>
      </Card>
    );
  }

  const walkSec = (session.arrivedAt - session.leftAt) / 1000;
  return (
    <Card className="p-5">
      {header}
      <div className="mt-5">
        <div className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          {depIn > 0 ? "Kommt in" : depIn > -30 ? "Kommt jetzt" : "Später als angekündigt"}
        </div>
        <div className="tabular text-[56px] font-bold leading-none tracking-[-0.04em] text-go">
          {depIn > -30 ? formatCountdown(Math.max(0, depIn)) : `+${formatCountdown(-depIn)}`}
        </div>
      </div>
      <p className="mt-3 text-[14px] text-muted">
        Dein Weg dauerte <b className="text-text">{formatDuration(walkSec)}</b> (geplant {formatDuration(session.plannedWalkSec)}).
      </p>
      <Button variant="secondary" className="mt-4 h-12 w-full text-[16px]" onClick={onLeft}>
        <TrainFront className="size-5" /> Sie fährt jetzt ab
      </Button>
      <p className="mt-2 text-center text-[12px] text-faint">
        Tippe, wenn die Türen schließen – so lernt die App, wie pünktlich diese Linie wirklich ist.
      </p>
    </Card>
  );
}

function learnedNote(r: WalkResult): string {
  const { reserveBefore: before, reserveAfter: after } = r;
  if (before === undefined || after === undefined) return "Gespeichert.";
  if (!r.reserveLearned) return "Gespeichert – noch zu wenige Fahrten, die Reserve bleibt vorerst beim Standard.";
  if (formatDuration(before) === formatDuration(after)) return `Gelernt – die Reserve für die ${r.lineName} bleibt bei ${formatDuration(after)}.`;
  return `Gelernt – Reserve für die ${r.lineName} jetzt ${formatDuration(after)} (vorher ${formatDuration(before)}).`;
}

export function WalkResultCard({ result, onDismiss }: { result: WalkResult; onDismiss: () => void }) {
  const w = result.waitSec;
  const tone = result.missed || w < 20 ? "hurry" : w <= 150 ? "go" : "soon";
  const headline = result.missed
    ? `Schade – die ${result.lineName} war schon weg`
    : `${w < 20 ? "Knapp!" : w <= 150 ? "Gut getimt" : "Etwas zu früh"} – du hast ${formatDuration(w)} auf die ${result.lineName} gewartet`;
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-3xl p-4",
        tone === "go" && "bg-go-bg",
        tone === "soon" && "bg-soon-bg",
        tone === "hurry" && "bg-hurry-bg",
      )}
      role="status"
    >
      <Timer className={cn("mt-0.5 size-5 shrink-0", { go: "text-go", soon: "text-soon", hurry: "text-hurry" }[tone])} />
      <div className="min-w-0 flex-1 text-[14px]">
        <div className="font-semibold">{headline}</div>
        <div className="text-muted">
          Weg: {formatDuration(result.walkSec)} (geplant {formatDuration(result.plannedWalkSec)})
          {result.earlySec ? ` · sie fuhr ${formatDuration(result.earlySec)} vor der Prognose ab` : ""}
          {result.learned && (result.missed || result.confirmed) ? `. ${learnedNote(result)}` : ""}
        </div>
      </div>
      <button type="button" aria-label="Schließen" onClick={onDismiss} className="text-muted">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function WalkSuggestionCard({
  suggestion,
  onAccept,
  onDismiss,
}: {
  suggestion: WalkSuggestion;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const fmt = (m: number) => (Number.isInteger(m) ? `${m} min` : `${m.toFixed(1).replace(".0", "").replace(".", ",")} min`);
  return (
    <div className="rounded-3xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <Ruler className="mt-0.5 size-5 shrink-0 text-accent" />
        <div className="text-[14px]">
          <div className="font-semibold">
            Dein Weg zur Station {suggestion.stationName} dauert etwa {formatDuration(Math.round(suggestion.medianSec / 5) * 5)}
          </div>
          <div className="text-muted">
            Gemessen bei {suggestion.samples} Fahrten ({suggestion.tripName}). Auf {fmt(suggestion.suggestedMin)} statt{" "}
            {fmt(suggestion.currentMin)} ändern?
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" className="h-9 px-3" onClick={onDismiss}>
          Behalten
        </Button>
        <Button variant="primary" className="h-9 px-3" onClick={onAccept}>
          Auf {fmt(suggestion.suggestedMin)} ändern
        </Button>
      </div>
    </div>
  );
}
