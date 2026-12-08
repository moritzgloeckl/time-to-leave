/**
 * Learns how far real departures deviate from the forecast you saw when you left home.
 *
 * Two sources of evidence:
 *
 * 1. Forecast drift (automatic, while the app is open). Every snapshot of live data
 *    records what departure time was predicted 1, 2, 3 … minutes ahead. Wiener Linien
 *    removes a vehicle from the monitor at its final predicted time (we measured
 *    this), so the final forecast is the best "actual" the feed can offer. This
 *    captures how much forecasts move in the last minutes – e.g. a train announced
 *    for 08:14 at 08:08 that ends up leaving 08:13.
 *
 * 2. Ground truth (from the platform). "It's leaving now" / "It already left" tell
 *    us when the vehicle really left. Only this catches trains that leave before
 *    even their final forecast. These samples are weighted higher.
 *
 * Leaving early is the expensive mistake, so plans use the 10th percentile of the
 * errors: you're on the platform in time for nine out of ten departures.
 */
import type { Leg, LiveDeparture, LiveLine } from "./types";
import { lineKind, type LineKind } from "./lines";
import { legKey, type Risk, type RiskFn } from "./timing";

export interface Sample {
  /** leg key `${stopId}:${lineId}` */
  k: string;
  /** line name, used for kind-level fallbacks */
  n: string;
  /** prediction was real-time (1) or timetable (0) */
  r: 0 | 1;
  /** lead time bucket in minutes (prediction made this long before departure) */
  b: number;
  /** error in seconds: actual − predicted (negative = left early) */
  e: number;
  /** when the sample was recorded (epoch ms) */
  t: number;
  /** 1 = confirmed by the user on the platform (ground truth), weighted higher */
  g?: 1;
}

/** Forecasts seen for one vehicle, by lead-time bucket (minutes). */
export type PredictionHistory = Record<number, { p: number; r: 0 | 1 }>;

/** Ground-truth samples count this many times when estimating the margin. */
const GROUND_TRUTH_WEIGHT = 3;

interface Tracked {
  key: string;
  name: string;
  lastTime: number;
  lastSeen: number;
  preds: Record<number, { p: number; r: 0 | 1 }>;
}

const MAX_BUCKET = 20;
const MAX_SAMPLES = 4000;
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
/** Ignore a disappearance if we had not looked for longer than this (gap in polling). */
const MAX_GAP_MS = 75_000;
const MIN_SAMPLES_LEG = 8;
const MIN_SAMPLES_KIND = 20;
const MAX_RISK = 180;

/**
 * Defaults until enough has been learned, from a rush-hour recording of the live feed
 * (5 s polling, Dec 2026). U-Bahn trains left later than their forecast (median ~55 s),
 * never more than 12 s earlier from 8 min out, so the buffer alone is enough (no misses
 * even at 45 s). Trams/buses with live data left 30+ s before their forecast in about
 * 1 of 4 cases; a bigger margin barely helped. Trams without live data often leave
 * more than 1 min ahead of the timetable (tram D: about 1 in 5), so they get 2 min.
 */
export const DEFAULT_RISK: Record<LineKind, { realtime: number; scheduled: number }> = {
  metro: { realtime: 0, scheduled: 90 },
  tram: { realtime: 45, scheduled: 120 },
  bus: { realtime: 45, scheduled: 120 },
  night: { realtime: 45, scheduled: 120 },
  regional: { realtime: 45, scheduled: 120 },
};

export function quantile(values: number[], q: number): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export class PredictionLearner {
  samples: Sample[];
  private tracked = new Map<string, Tracked>();

  constructor(samples: Sample[] = []) {
    this.samples = samples;
  }

  /**
   * Feed one live-data snapshot. `requested` are the leg keys that were part of
   * the request, so we can tell "vehicle gone" from "not asked for".
   * Returns the number of new samples learned.
   */
  observe(lines: LiveLine[], requested: Set<string>, nowMs: number): number {
    const present = new Set<string>();
    for (const line of lines) {
      const lk = legKey(line);
      if (!requested.has(lk)) continue;
      for (const dep of line.departures) {
        const time = Date.parse(dep.time);
        if (!Number.isFinite(time)) continue;
        const id = `${lk}@${dep.planned}`;
        present.add(id);
        let t = this.tracked.get(id);
        if (!t) {
          t = { key: lk, name: line.name, lastTime: time, lastSeen: nowMs, preds: {} };
          this.tracked.set(id, t);
        }
        const bucket = Math.round((time - nowMs) / 60_000);
        if (bucket >= 1 && bucket <= MAX_BUCKET && !t.preds[bucket]) {
          t.preds[bucket] = { p: time, r: dep.realtime ? 1 : 0 };
        }
        t.lastTime = time;
        t.lastSeen = nowMs;
      }
    }

    let learned = 0;
    for (const [id, t] of this.tracked) {
      if (present.has(id)) continue;
      if (!requested.has(t.key)) {
        if (nowMs - t.lastSeen > 30 * 60_000) this.tracked.delete(id);
        continue;
      }
      this.tracked.delete(id);
      const gap = nowMs - t.lastSeen;
      const lastLead = t.lastTime - t.lastSeen;
      // Only trust it if we were watching closely and it was about to leave.
      if (gap > MAX_GAP_MS || lastLead > 90_000) continue;
      // It left somewhere between the last time we saw it and now.
      const actual = Math.min(nowMs, Math.max(t.lastSeen, t.lastTime));
      for (const [b, { p, r }] of Object.entries(t.preds)) {
        this.samples.push({ k: t.key, n: t.name, r, b: Number(b), e: Math.round((actual - p) / 1000), t: nowMs });
        learned++;
      }
    }
    if (learned) this.prune(nowMs);
    return learned;
  }

  /**
   * The user saw the vehicle leave (or found it gone). `actualMs` is when it left,
   * `history` the forecasts we had for it. These are the most valuable samples:
   * they reveal early departures that the live feed itself never shows.
   */
  addGroundTruth(key: string, lineName: string, history: PredictionHistory, actualMs: number, nowMs: number): number {
    let n = 0;
    for (const [b, { p, r }] of Object.entries(history)) {
      // More than 3 min off the forecast is almost certainly a different vehicle – don't learn from it.
      if (Math.abs(actualMs - p) > 180_000) continue;
      this.samples.push({ k: key, n: lineName, r, b: Number(b), e: Math.round((actualMs - p) / 1000), t: nowMs, g: 1 });
      n++;
    }
    // Don't also learn the same vehicle from its disappearance.
    for (const [id, t] of this.tracked) if (t.key === key && Math.abs(t.lastTime - actualMs) < 10 * 60_000) this.tracked.delete(id);
    if (n) this.prune(nowMs);
    return n;
  }

  /** Take back the confirmation recorded at `t` (undo). */
  removeGroundTruth(key: string, t: number): number {
    const before = this.samples.length;
    this.samples = this.samples.filter((s) => !(s.g && s.k === key && s.t === t));
    return before - this.samples.length;
  }

  prune(nowMs: number) {
    this.samples = this.samples.filter((s) => nowMs - s.t < MAX_AGE_MS).slice(-MAX_SAMPLES);
  }

  private errors(filter: (s: Sample) => boolean, bucket: number): number[] {
    const out: number[] = [];
    for (const s of this.samples) {
      // Confirmations are rare, so they count across a wider range of lead times.
      if (Math.abs(s.b - bucket) > (s.g ? 6 : 2) || !filter(s)) continue;
      for (let i = 0; i < (s.g ? GROUND_TRUTH_WEIGHT : 1); i++) out.push(s.e);
    }
    return out;
  }

  /** Safety margin (seconds) for a departure predicted `leadSeconds` ahead. */
  risk(leg: Pick<Leg, "stopId" | "lineId" | "lineName">, realtime: boolean, leadSeconds: number): Risk {
    const key = legKey(leg);
    const r = realtime ? 1 : 0;
    const bucket = Math.min(MAX_BUCKET, Math.max(1, Math.round(leadSeconds / 60)));
    const kind = lineKind(leg.lineName);
    let errs = this.errors((s) => s.k === key && s.r === r, bucket);
    if (errs.length < MIN_SAMPLES_LEG) {
      errs = this.errors((s) => s.r === r && lineKind(s.n) === kind, bucket);
      if (errs.length < MIN_SAMPLES_KIND) {
        const d = DEFAULT_RISK[kind];
        return { seconds: realtime ? d.realtime : d.scheduled, source: "default" };
      }
    }
    const early = -quantile(errs, 0.1);
    return { seconds: Math.round(Math.min(MAX_RISK, Math.max(0, early) + 5)), source: "learned" };
  }

  riskFn(bufferSeconds: number): RiskFn {
    return (leg: Leg, dep: LiveDeparture) =>
      // The prediction that matters is the one made at the moment you leave home.
      this.risk(leg, dep.realtime, leg.walkMinutes * 60 + bufferSeconds);
  }

  /** Summary per leg for the settings screen. */
  stats(key: string) {
    const rows = this.samples.filter((s) => s.k === key);
    const rt = rows.filter((s) => s.r === 1 && s.b >= 2 && s.b <= 8).map((s) => s.e);
    const departures = new Set(rows.map((s) => s.t)).size;
    const confirmed = new Set(rows.filter((s) => s.g).map((s) => s.t)).size;
    return {
      departures,
      confirmed,
      earliest: rt.length ? Math.min(...rt) : null,
      p10: rt.length >= 5 ? quantile(rt, 0.1) : null,
      median: rt.length >= 5 ? quantile(rt, 0.5) : null,
      p90: rt.length >= 5 ? quantile(rt, 0.9) : null,
    };
  }
}

/**
 * Suggested walking time (minutes, 0.5 steps) from measured walks in seconds.
 * Uses the 70th percentile of the last 7 walks so a slightly slow day still works.
 * Returns null if there is not enough data or the change would be < 30 s.
 */
/**
 * Drop walks that don't look like the others: a tap forgotten until the tram came,
 * or one made at the door. Judged against the walks themselves, not the configured
 * time, so a badly configured time can still be corrected.
 */
export function plausibleWalks(walkSeconds: number[]): number[] {
  if (walkSeconds.length < 3) return walkSeconds;
  const median = quantile(walkSeconds, 0.5);
  return walkSeconds.filter((w) => w <= median * 1.5 + 30 && w >= median * 0.5 - 30);
}

export function suggestWalkMinutes(walkSeconds: number[], currentMinutes: number, minSamples = 3): number | null {
  const recent = plausibleWalks(walkSeconds.slice(-7));
  if (recent.length < minSamples) return null;
  const p70 = quantile(recent, 0.7);
  const suggested = Math.max(0.5, Math.round((p70 / 60) * 2) / 2);
  return Math.abs(suggested - currentMinutes) < 0.5 ? null : suggested;
}
