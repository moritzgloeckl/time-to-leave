"use client";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  newId,
  setStationWalk,
  walkKey,
  walkLogStore,
  walkSessionStore,
  useStore,
  type WalkSession,
} from "@/lib/client/store";
import { legKey, type DepartureOption } from "@/lib/timing";
import type { LiveLine, Trip } from "@/lib/types";
import { quantile, suggestWalkMinutes } from "@/lib/learning";
import { getLearner, persistLearner } from "@/lib/client/learner";

function bucketOf(departureMs: number, nowMs: number) {
  return Math.round((departureMs - nowMs) / 60_000);
}

export interface WalkResult {
  lineName: string;
  waitSec: number;
  /** The user found the vehicle already gone. */
  missed?: boolean;
  /** Confirmed by the user ("It's leaving now"). */
  confirmed?: boolean;
  /** Whether this trip taught the learner something (false if it looked like another vehicle). */
  learned?: boolean;
  /** How much earlier than forecast it really left (seconds), if it did. */
  earlySec?: number;
  /** Safety margin for this line before and after learning from this trip (seconds). */
  reserveBefore?: number;
  reserveAfter?: number;
  /** Whether the margin after this trip comes from learned data or is still the default. */
  reserveLearned?: boolean;
  walkSec: number;
  plannedWalkSec: number;
  at: number;
}

// Last result lives outside React state (set from a clock-driven effect).
let lastResult: WalkResult | null = null;
const listeners = new Set<() => void>();
function setResult(r: WalkResult | null) {
  lastResult = r;
  listeners.forEach((l) => l());
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export interface WalkSuggestion {
  tripId: string;
  tripName: string;
  stationName: string;
  key: string;
  samples: number;
  currentMin: number;
  suggestedMin: number;
  medianSec: number;
}

const MIN_SAMPLES = 3;
/** Without a tap on the platform, end the wait this long after the last forecast. */
const PLATFORM_TIMEOUT_MS = 10 * 60_000;

export function useWalk({ trips, byKey, now }: { trips: Trip[]; byKey: Map<string, LiveLine>; now: number }) {
  const session = useStore(walkSessionStore);
  const log = useStore(walkLogStore);
  const result = useSyncExternalStore(subscribe, () => lastResult, () => null);

  const start = useCallback((trip: Trip, option: DepartureOption) => {
    const s: WalkSession = {
      id: newId(),
      tripId: trip.id,
      stopId: option.leg.stopId,
      lineId: option.leg.lineId,
      lineName: option.leg.lineName,
      towards: option.departure.towards || option.leg.towards,
      stationName: option.leg.stationName,
      planned: option.departure.planned,
      plannedWalkSec: Math.round(option.leg.walkMinutes * 60),
      leftAt: Date.now(),
      departureMs: option.departureMs,
      realtime: option.departure.realtime,
      preds: {},
    };
    const b = bucketOf(option.departureMs, s.leftAt);
    if (b >= 1 && b <= 20) s.preds![b] = { p: option.departureMs, r: option.departure.realtime ? 1 : 0 };
    walkSessionStore.set(s);
    setResult(null);
  }, []);

  const arrive = useCallback(() => {
    const s = walkSessionStore.get();
    if (!s || s.arrivedAt) return;
    const arrivedAt = Date.now();
    const walkSec = Math.round((arrivedAt - s.leftAt) / 1000);
    // Ignore obviously broken samples (forgot to tap, or tapped twice by accident).
    if (walkSec >= 20 && walkSec <= 60 * 60) {
      walkLogStore.set((prev) => ({ ...prev, walks: [...prev.walks, { k: walkKey(s.tripId, s.stationName), walkSec, t: arrivedAt }].slice(-300) }));
    }
    walkSessionStore.set({ ...s, arrivedAt });
  }, []);

  const cancel = useCallback(() => walkSessionStore.set(null), []);

  /** Ground truth from the platform: it left right now (confirmed) or was already gone (missed). */
  const finishWithTruth = useCallback((kind: "left" | "missed") => {
    const s = walkSessionStore.get();
    if (!s) return;
    const now = Date.now();
    const arrivedAt = s.arrivedAt ?? now;
    if (!s.arrivedAt) {
      const walkSec = Math.round((now - s.leftAt) / 1000);
      if (walkSec >= 20 && walkSec <= 3600) {
        walkLogStore.set((prev) => ({ ...prev, walks: [...prev.walks, { k: walkKey(s.tripId, s.stationName), walkSec, t: now }].slice(-300) }));
      }
    }
    // When it was already gone we only know it left before now – use now (conservative: underestimates how early).
    const actual = now;
    const lastForecast = s.departureMs;
    const history = { ...(s.preds ?? {}) };
    // The latest forecast matters most: it's what the plan was based on at the end.
    history[1] ??= { p: lastForecast, r: s.realtime === false ? 0 : 1 };
    // Margin at the lead time you left with, so the card can say whether it really changed.
    const learner = getLearner();
    const leadSec = Math.max(...Object.keys(history).map(Number), Math.round(s.plannedWalkSec / 60)) * 60;
    const rt = s.realtime !== false;
    const before = learner.risk(s, rt, leadSec);
    learner.addGroundTruth(legKey(s), s.lineName, history, actual, now);
    persistLearner(true);
    const after = learner.risk(s, rt, leadSec);

    const waitSec = kind === "left" ? Math.max(0, Math.round((actual - arrivedAt) / 1000)) : 0;
    if (kind === "left") {
      walkLogStore.set((prev) => ({ ...prev, waits: [...prev.waits, { k: legKey(s), lineName: s.lineName, waitSec, t: now }].slice(-300) }));
    }
    const early = Math.round((lastForecast - actual) / 1000);
    walkSessionStore.set(null);
    setResult({
      lineName: s.lineName,
      waitSec,
      walkSec: Math.round((arrivedAt - s.leftAt) / 1000),
      plannedWalkSec: s.plannedWalkSec,
      at: now,
      missed: kind === "missed",
      learned: Math.abs(early) <= 180,
      // Far from the forecast → probably another vehicle; it was not learned from.
      confirmed: kind === "left" && Math.abs(early) <= 180,
      earlySec: early > 10 && early <= 180 ? early : undefined,
      reserveBefore: before.seconds,
      reserveAfter: after.seconds,
      reserveLearned: after.source === "learned",
    });
  }, []);
  const confirmLeft = useCallback(() => finishWithTruth("left"), [finishWithTruth]);
  const reportMissed = useCallback(() => finishWithTruth("missed"), [finishWithTruth]);
  const dismissResult = useCallback(() => setResult(null), []);

  // Follow the vehicle while waiting; when it has left, record the real wait.
  useEffect(() => {
    const s = session;
    if (!s || !now) return;
    const line = byKey.get(legKey(s));
    const dep = line?.departures.find((d) => d.planned === s.planned);
    if (dep) {
      const ms = Date.parse(dep.time);
      const b = bucketOf(ms, now);
      const preds = s.preds ?? {};
      const needPred = b >= 1 && b <= 20 && !preds[b];
      if (ms !== s.departureMs || needPred) {
        walkSessionStore.set({
          ...s,
          departureMs: ms,
          preds: needPred ? { ...preds, [b]: { p: ms, r: dep.realtime ? 1 : 0 } } : preds,
        });
      }
    }
    const gone = line !== undefined && !dep;
    // On the platform the user is the better source: the feed drops a vehicle at its forecast
    // time even when it is still standing there (late trams). So wait for "Sie fährt jetzt ab"
    // and only give up on our own long after the forecast, in case they forgot to tap.
    const finished = s.arrivedAt ? now > s.departureMs + PLATFORM_TIMEOUT_MS : gone || now > s.departureMs + 90_000;
    if (!finished) return;

    walkSessionStore.set(null);
    if (!s.arrivedAt) return;
    const departed = Math.min(now, Math.max(s.departureMs, s.arrivedAt));
    const waitSec = Math.round((departed - s.arrivedAt) / 1000);
    if (waitSec >= 0 && waitSec < 30 * 60) {
      walkLogStore.set((prev) => ({
        ...prev,
        waits: [...prev.waits, { k: legKey(s), lineName: s.lineName, waitSec, t: now }].slice(-300),
      }));
    }
    setResult({ lineName: s.lineName, waitSec, walkSec: Math.round((s.arrivedAt - s.leftAt) / 1000), plannedWalkSec: s.plannedWalkSec, at: now });
  }, [session, byKey, now]);

  const suggestions = useMemo<WalkSuggestion[]>(() => {
    const out: WalkSuggestion[] = [];
    for (const trip of trips) {
      for (const stationName of new Set(trip.legs.map((l) => l.stationName))) {
        const key = walkKey(trip.id, stationName);
        const samples = log.walks.filter((w) => w.k === key).slice(-7);
        if ((log.dismissed[key] ?? 0) >= samples.length) continue;
        const currentMin = trip.legs.find((l) => l.stationName === stationName)!.walkMinutes;
        const suggestedMin = suggestWalkMinutes(samples.map((w) => w.walkSec), currentMin, MIN_SAMPLES);
        if (suggestedMin === null) continue;
        out.push({
          tripId: trip.id,
          tripName: trip.name,
          stationName,
          key,
          samples: samples.length,
          currentMin,
          suggestedMin,
          medianSec: quantile(samples.map((w) => w.walkSec), 0.5),
        });
      }
    }
    return out;
  }, [trips, log]);

  const acceptSuggestion = useCallback((s: WalkSuggestion) => setStationWalk(s.tripId, s.stationName, s.suggestedMin), []);
  const dismissSuggestion = useCallback(
    (s: WalkSuggestion) => walkLogStore.set((prev) => ({ ...prev, dismissed: { ...prev.dismissed, [s.key]: s.samples } })),
    [],
  );

  return { session, result, start, arrive, cancel, confirmLeft, reportMissed, dismissResult, suggestions, acceptSuggestion, dismissSuggestion, log };
}
