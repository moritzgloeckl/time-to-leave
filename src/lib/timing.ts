import type { Leg, LiveDeparture, LiveLine } from "./types";

/** The latest you can arrive at the platform before departure and still board. */
export const MIN_PLATFORM_SECONDS = 15;
/**
 * A brisk walk takes this share of the configured walking time. Departures you could only catch
 * this way are still listed (as "hurry") – a walking time set a bit too long must not hide a bus
 * you can easily make.
 */
export const BRISK_WALK_FACTOR = 0.6;

export type RiskSource = "learned" | "default";
export interface Risk {
  seconds: number;
  source: RiskSource;
}
export type RiskFn = (leg: Leg, departure: LiveDeparture) => Risk;
export const NO_RISK: RiskFn = () => ({ seconds: 0, source: "default" });

export type Urgency = "relaxed" | "soon" | "ready" | "go" | "hurry";

export interface DepartureOption {
  legIndex: number;
  leg: Leg;
  departure: LiveDeparture;
  /** Unique key of this trip on this leg. */
  key: string;
  departureMs: number;
  /** When you should leave to arrive `buffer` seconds before departure. */
  leaveAtMs: number;
  /** Absolute latest moment to leave and still make it. */
  latestLeaveMs: number;
  /** Last moment to leave at a brisk walk. */
  briskLeaveMs: number;
  /** Safety margin because the vehicle may leave earlier than predicted. */
  riskSeconds: number;
  riskSource: RiskSource;
  /** Seconds until `leaveAtMs` (negative once you should already be on your way). */
  secondsUntilLeave: number;
  /** Seconds you would stand on the platform if you left right now (assuming the prediction is exact). */
  waitIfLeftNow: number;
  urgency: Urgency;
}

export function legKey(leg: Pick<Leg, "stopId" | "lineId">): string {
  return `${leg.stopId}:${leg.lineId}`;
}

export interface LineGroup {
  /**
   * `${lineId}|${towards}` – one line in one direction, possibly served from several platforms –
   * or `bundle|${name}` for several lines the user merged because they go to the same place.
   */
  key: string;
  legs: Leg[];
  /** Destination name of a merged group. */
  bundle?: string;
}

/** Groups a start point's legs by line and direction (or merged bundle), keeping the order they were added in. */
export function lineGroups(legs: Leg[]): LineGroup[] {
  const map = new Map<string, LineGroup>();
  for (const leg of legs) {
    const key = leg.bundle ? `bundle|${leg.bundle}` : `${leg.lineId}|${leg.towards}`;
    const g = map.get(key) ?? { key, legs: [], ...(leg.bundle ? { bundle: leg.bundle } : {}) };
    g.legs.push(leg);
    map.set(key, g);
  }
  return [...map.values()];
}

/** Distinct line names of a group, in order. */
export function groupLineNames(legs: Leg[]): string[] {
  return [...new Set(legs.map((l) => l.lineName))];
}

/**
 * Destination name without what differs between lines going to the same place:
 * "Hietzing U" → "Hietzing", "Bhf. Meidling S U, Eichenstraße" → "Meidling",
 * "Bhf. Atzgersdorf S (üb. Rosenhügelstr.)" → "Atzgersdorf".
 */
export function cleanDestination(name: string): string {
  let s = name.replace(/\([^)]*\)/g, " ").split(",")[0];
  s = s.replace(/^\s*(Bhf\.|Bahnhof)\s+/i, "");
  s = s.replace(/(\s+(U|S|S U|U S|Bf\.?|Bhf\.?))+\s*$/i, "");
  return s.replace(/\s+/g, " ").trim();
}

export interface BundleSuggestion {
  stationName: string;
  /** Destination name for the merged card. */
  label: string;
  legs: Leg[];
}

/**
 * Lines at the same stop that go to the same place, which the user may want as one card.
 * Only suggested (never merged on its own): destination names in the feed are not always reliable.
 */
export function bundleSuggestions(legs: Leg[]): BundleSuggestion[] {
  const map = new Map<string, BundleSuggestion>();
  for (const leg of legs) {
    const label = leg.bundle || cleanDestination(leg.towards);
    if (!label) continue;
    const key = `${leg.stationName}|${label.toLowerCase()}`;
    const s = map.get(key) ?? { stationName: leg.stationName, label, legs: [] };
    s.legs.push(leg);
    map.set(key, s);
  }
  return [...map.values()].filter(
    (s) => groupLineNames(s.legs).length > 1 && !s.legs.every((l) => l.bundle && l.bundle === s.legs[0].bundle),
  );
}

/** Merge these legs into one card called `label`. */
export function applyBundle(all: Leg[], members: Leg[], label: string): Leg[] {
  const keys = new Set(members.map((l) => `${l.stopId}|${l.lineId}|${l.towards}`));
  return all.map((l) => (keys.has(`${l.stopId}|${l.lineId}|${l.towards}`) ? { ...l, bundle: label } : l));
}

/** Show the lines of a merged card separately again. */
export function removeBundle(all: Leg[], label: string): Leg[] {
  return all.map((l) => {
    if (l.bundle !== label) return l;
    const { bundle: _bundle, ...rest } = l;
    return rest;
  });
}

export function urgencyFor(secondsUntilLeave: number, waitIfLeftNow: number): Urgency {
  if (secondsUntilLeave > 180) return "relaxed";
  if (secondsUntilLeave > 60) return "soon";
  if (secondsUntilLeave > 0) return "ready";
  if (waitIfLeftNow >= 30) return "go";
  return "hurry";
}

export function buildOption(
  leg: Leg,
  legIndex: number,
  departure: LiveDeparture,
  nowMs: number,
  bufferSeconds: number,
  risk: Risk = { seconds: 0, source: "default" },
): DepartureOption {
  const departureMs = Date.parse(departure.time);
  const walkMs = Math.round(leg.walkMinutes * 60_000);
  const leaveAtMs = departureMs - walkMs - (bufferSeconds + risk.seconds) * 1000;
  const latestLeaveMs = departureMs - walkMs - MIN_PLATFORM_SECONDS * 1000;
  const briskLeaveMs = departureMs - Math.round(walkMs * BRISK_WALK_FACTOR) - MIN_PLATFORM_SECONDS * 1000;
  const secondsUntilLeave = Math.round((leaveAtMs - nowMs) / 1000);
  const waitIfLeftNow = Math.round((departureMs - walkMs - nowMs) / 1000);
  return {
    legIndex,
    leg,
    departure,
    key: `${legKey(leg)}@${departure.planned}`,
    departureMs,
    leaveAtMs,
    latestLeaveMs,
    briskLeaveMs,
    riskSeconds: risk.seconds,
    riskSource: risk.source,
    secondsUntilLeave,
    waitIfLeftNow,
    urgency: urgencyFor(secondsUntilLeave, waitIfLeftNow - risk.seconds),
  };
}

/** Still reachable if you walk briskly. */
export function isCatchable(option: DepartureOption, nowMs: number): boolean {
  return nowMs <= option.briskLeaveMs;
}

/**
 * All upcoming departures for a trip, across all its legs, ordered by the time
 * you need to leave. Departures you can no longer reach even at a brisk walk are dropped.
 */
export function tripOptions(
  legs: Leg[],
  liveByKey: Map<string, LiveLine>,
  nowMs: number,
  bufferSeconds: number,
  riskFn: RiskFn = NO_RISK,
): DepartureOption[] {
  const options: DepartureOption[] = [];
  legs.forEach((leg, legIndex) => {
    const live = liveByKey.get(legKey(leg));
    if (!live) return;
    for (const dep of live.departures) {
      if (!dep.time || Number.isNaN(Date.parse(dep.time))) continue;
      const option = buildOption(leg, legIndex, dep, nowMs, bufferSeconds, riskFn(leg, dep));
      if (isCatchable(option, nowMs)) options.push(option);
    }
  });
  options.sort((a, b) => a.leaveAtMs - b.leaveAtMs || a.departureMs - b.departureMs);
  return options;
}

/**
 * While still walking: give up this long after the forecast departure. Not earlier
 * just because the feed dropped it – the vehicle may still be boarding when you get there.
 */
export const WALK_GIVE_UP_MS = 3 * 60_000;
/** Taps this soon after the previous step are a double tap, not an answer. */
export const DOUBLE_TAP_MS = 2500;
/**
 * Once on the platform, only the user knows when it really left: the feed drops a
 * departure as soon as its forecast time passes, while the vehicle may still be boarding.
 * Only end on our own when the user has clearly forgotten to tap.
 */
export const PLATFORM_GIVE_UP_MS = 10 * 60_000;

/**
 * Whether a walk session should end without the user's input. The live feed dropping
 * the departure never ends it: that only means its forecast time has passed.
 */
export function walkAutoFinish(s: { arrivedAt?: number; departureMs: number }, nowMs: number): boolean {
  return nowMs > s.departureMs + (s.arrivedAt ? PLATFORM_GIVE_UP_MS : WALK_GIVE_UP_MS);
}

/** A confirmation further than this from the forecast is not the same vehicle – or a forgotten tap. */
export const CONFIRM_MAX_OFF_MS = 180_000;

/**
 * When it really left, for the waiting-time log. A tap long after the forecast
 * (forgot to tap, tapped from the tram) or no tap at all falls back to the forecast,
 * so it never shows up as a long wait.
 */
export function platformDepartureMs(forecastMs: number, arrivedAt: number, tappedAt?: number): number {
  const t = tappedAt !== undefined && Math.abs(tappedAt - forecastMs) <= CONFIRM_MAX_OFF_MS ? tappedAt : forecastMs;
  return Math.max(t, arrivedAt);
}

/** Find an option again after a data refresh (same leg + same scheduled trip). */
export function findOption(options: DepartureOption[], key: string): DepartureOption | undefined {
  return options.find((o) => o.key === key);
}

// ---------- Formatting ----------

const timeFormatter = new Intl.DateTimeFormat("de-AT", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Vienna",
});

export function formatClock(ms: number): string {
  return timeFormatter.format(new Date(ms));
}

/** 3:07 style countdown (or 1:02:03 for very long ones). */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Human "in 4 min" / "in 40 s" style. */
export function formatRelative(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  if (s < 60) return `${Math.max(0, s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

/** Precise short duration: "45 s", "2 min", "1 min 30 s". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m} min ${rest} s` : `${m} min`;
}
