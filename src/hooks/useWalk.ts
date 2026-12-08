"use client";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  newId,
  setStationWalk,
  walkKey,
  walkLogStore,
  walkSessionStore,
  useStore,
  type WalkLog,
  type WalkSession,
} from "@/lib/client/store";
import { CONFIRM_MAX_OFF_MS, DOUBLE_TAP_MS, legKey, platformDepartureMs, walkAutoFinish, type DepartureOption } from "@/lib/timing";
import type { LiveLine, Trip } from "@/lib/types";
import { plausibleWalks, quantile, suggestWalkMinutes } from "@/lib/learning";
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
  /** Nobody tapped (or tapped far too late): the wait is counted up to the forecast. */
  assumed?: boolean;
  /** Whether this trip taught the learner something (false if it looked like another vehicle). */
  learned?: boolean;
  /** How much earlier than forecast it really left (seconds), if it did. */
  earlySec?: number;
  walkSec: number;
  plannedWalkSec: number;
  at: number;
  /** The result came from a tap and can be taken back. */
  undoable?: boolean;
}

/** What a tap changed, so it can be taken back from the result card. */
interface UndoState {
  session: WalkSession;
  log: WalkLog;
  learnedAt?: number;
}
let undoState: UndoState | null = null;

// Last result lives outside React state (set from a clock-driven effect).
let lastResult: WalkResult | null = null;
const listeners = new Set<() => void>();
function setResult(r: WalkResult | null, undo: UndoState | null = null) {
  lastResult = r;
  undoState = undo;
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
    // Second tap of the "leave now" double tap.
    if (arrivedAt - s.leftAt < DOUBLE_TAP_MS) return;
    const walkSec = Math.round((arrivedAt - s.leftAt) / 1000);
    // Only plausible walks teach the walking time: not a tap at the door, and not one
    // made only once the vehicle had come and gone (forgot to tap on arrival).
    if (walkSec >= 20 && walkSec <= 60 * 60 && arrivedAt <= s.departureMs + 60_000) {
      walkLogStore.set((prev) => ({ ...prev, walks: [...prev.walks, { k: walkKey(s.tripId, s.stationName), walkSec, t: arrivedAt }].slice(-300) }));
    }
    walkSessionStore.set({ ...s, arrivedAt });
  }, []);

  /** "Not there yet" – take back a mistaken "I'm on the platform". */
  const unarrive = useCallback(() => {
    const s = walkSessionStore.get();
    if (!s?.arrivedAt) return;
    const k = walkKey(s.tripId, s.stationName);
    walkLogStore.set((prev) => ({ ...prev, walks: prev.walks.filter((w) => !(w.k === k && w.t === s.arrivedAt)) }));
    walkSessionStore.set({ ...s, arrivedAt: undefined });
  }, []);

  const cancel = useCallback(() => walkSessionStore.set(null), []);

  /** Ground truth from the platform: it left right now (confirmed) or was already gone (missed). */
  const finishWithTruth = useCallback((kind: "left" | "missed") => {
    const s = walkSessionStore.get();
    if (!s) return;
    const now = Date.now();
    // Second tap of a double tap on the button that was there a moment ago.
    if (now - (s.arrivedAt ?? s.leftAt) < DOUBLE_TAP_MS) return;
    const undo: UndoState = { session: s, log: walkLogStore.get() };
    // Without "I'm on the platform" we don't know when they got there: no walk sample,
    // and the wait counts from now.
    const arrivedAt = s.arrivedAt ?? now;
    // When it was already gone we only know it left before now – use now (conservative: underestimates how early).
    const actual = now;
    const lastForecast = s.departureMs;
    const history = { ...(s.preds ?? {}) };
    // The latest forecast matters most: it's what the plan was based on at the end.
    history[1] ??= { p: lastForecast, r: s.realtime === false ? 0 : 1 };
    if (getLearner().addGroundTruth(legKey(s), s.lineName, history, actual, now)) undo.learnedAt = now;
    persistLearner(true);

    const early = Math.round((lastForecast - actual) / 1000);
    const plausible = Math.abs(lastForecast - actual) <= CONFIRM_MAX_OFF_MS;
    const waitSec = kind === "left" ? Math.round((platformDepartureMs(lastForecast, arrivedAt, actual) - arrivedAt) / 1000) : 0;
    if (kind === "left") {
      walkLogStore.set((prev) => ({ ...prev, waits: [...prev.waits, { k: legKey(s), lineName: s.lineName, waitSec, t: now }].slice(-300) }));
    }
    walkSessionStore.set(null);
    setResult({
      lineName: s.lineName,
      waitSec,
      walkSec: Math.round((arrivedAt - s.leftAt) / 1000),
      plannedWalkSec: s.plannedWalkSec,
      at: now,
      missed: kind === "missed",
      learned: plausible,
      // Far from the forecast → another vehicle or a forgotten tap; not learned from.
      confirmed: kind === "left" && plausible,
      assumed: kind === "left" && !plausible,
      earlySec: early > 10 && early <= 180 ? early : undefined,
      undoable: true,
    }, undo);
  }, []);

  /** Take back the last "It's leaving now" / "It already left" and resume tracking. */
  const undoResult = useCallback(() => {
    const u = undoState;
    if (!u || walkSessionStore.get()) return;
    if (u.learnedAt !== undefined && getLearner().removeGroundTruth(legKey(u.session), u.learnedAt)) persistLearner(true);
    walkLogStore.set(u.log);
    walkSessionStore.set(u.session);
    setResult(null);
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
    if (!walkAutoFinish(s, now)) return;

    walkSessionStore.set(null);
    if (!s.arrivedAt) return;
    // Nobody tapped: count the wait up to the forecast, never up to when we gave up.
    const waitSec = Math.round((platformDepartureMs(s.departureMs, s.arrivedAt) - s.arrivedAt) / 1000);
    if (waitSec >= 0 && waitSec < 30 * 60) {
      walkLogStore.set((prev) => ({
        ...prev,
        waits: [...prev.waits, { k: legKey(s), lineName: s.lineName, waitSec, t: now }].slice(-300),
      }));
    }
    setResult({
      lineName: s.lineName,
      waitSec,
      walkSec: Math.round((s.arrivedAt - s.leftAt) / 1000),
      plannedWalkSec: s.plannedWalkSec,
      at: now,
      assumed: true,
    });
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
          medianSec: quantile(plausibleWalks(samples.map((w) => w.walkSec)), 0.5),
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

  return { session, result, start, arrive, unarrive, cancel, confirmLeft, reportMissed, dismissResult, undoResult, suggestions, acceptSuggestion, dismissSuggestion, log };
}
