"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DeparturesResponse, Disruption, Leg, LiveLine } from "@/lib/types";
import { legKey } from "@/lib/timing";
import { getLearner, persistLearner } from "@/lib/client/learner";

const POLL_MS = 20_000;
const FAST_POLL_MS = 15_000;
const MAX_BACKOFF_MS = 60_000;

/** Last good data per set of stops, so the app shows something right away – also without signal. */
const SNAPSHOT_KEY = "ttl.live.v1";
const SNAPSHOT_MAX_AGE_MS = 3 * 60 * 60_000;
interface Snapshot {
  savedAt: number;
  lines: LiveLine[];
  disruptions: Disruption[];
}

function readSnapshot(stops: string): Snapshot | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "{}") as Record<string, Snapshot>;
    const snap = all[stops];
    if (snap && Array.isArray(snap.lines) && Date.now() - snap.savedAt < SNAPSHOT_MAX_AGE_MS) return snap;
  } catch {
    /* ignore */
  }
  return undefined;
}

function writeSnapshot(stops: string, snap: Snapshot) {
  try {
    const all = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "{}") as Record<string, Snapshot>;
    all[stops] = snap;
    // Keep only the few most recent sets of stops.
    const keep = Object.entries(all)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, 4);
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    /* storage full or blocked */
  }
}

export interface LiveData {
  byKey: Map<string, LiveLine>;
  disruptions: Disruption[];
  /** Client time (ms) of the last successful update. */
  updatedAt: number | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
  /** Correction to add to Date.now() if the device clock is clearly off. */
  clockOffsetMs: number;
}

export function useLiveData(legs: Leg[], fast = false): LiveData {
  const stopIds = useMemo(() => [...new Set(legs.map((l) => l.stopId))].sort((a, b) => a - b), [legs]);
  const requested = useMemo(() => new Set(legs.map(legKey)), [legs]);
  const stopsParam = stopIds.join(",");

  const [state, setState] = useState<{
    byKey: Map<string, LiveLine>;
    disruptions: Disruption[];
    updatedAt: number | null;
    error: string | null;
    loading: boolean;
    clockOffsetMs: number;
  }>({ byKey: new Map(), disruptions: [], updatedAt: null, error: null, loading: false, clockOffsetMs: 0 });

  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef<AbortController | null>(null);
  const requestedRef = useRef(requested);
  useEffect(() => {
    requestedRef.current = requested;
  }, [requested]);

  const load = useCallback(async () => {
    if (!stopsParam) return;
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    const snap = readSnapshot(stopsParam);
    setState((s) => {
      if (s.updatedAt || !snap) return { ...s, loading: true };
      const byKey = new Map<string, LiveLine>();
      for (const line of snap.lines) byKey.set(legKey(line), line);
      return { ...s, byKey, disruptions: snap.disruptions ?? [], updatedAt: snap.savedAt, loading: true };
    });
    const started = Date.now();
    try {
      const res = await fetch(`/api/departures?stops=${stopsParam}`, { cache: "no-store", signal: ctrl.signal });
      const data = (await res.json()) as DeparturesResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const received = Date.now();
      const byKey = new Map<string, LiveLine>();
      for (const line of data.lines) byKey.set(legKey(line), line);

      let clockOffsetMs = 0;
      if (data.serverTime) {
        const serverMs = Date.parse(data.serverTime) + (data.ageMs ?? 0) + (received - started) / 2;
        const offset = serverMs - received;
        if (Math.abs(offset) > 20_000) clockOffsetMs = offset;
      }
      const learned = getLearner().observe(data.lines, requestedRef.current, received + clockOffsetMs);
      if (learned) persistLearner();
      failures.current = 0;
      writeSnapshot(stopsParam, { savedAt: received, lines: data.lines, disruptions: data.disruptions });
      setState({ byKey, disruptions: data.disruptions, updatedAt: received, error: null, loading: false, clockOffsetMs });
    } catch (err) {
      if (ctrl.signal.aborted) return;
      failures.current++;
      setState((s) => ({
        ...s,
        loading: false,
        error: typeof navigator !== "undefined" && !navigator.onLine ? "Du bist offline" : (err as Error).message || "Netzwerkfehler",
      }));
    }
  }, [stopsParam]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    if (document.visibilityState !== "visible") return;
    const base = fast ? FAST_POLL_MS : POLL_MS;
    const delay = failures.current ? Math.min(MAX_BACKOFF_MS, 5000 * 2 ** (failures.current - 1)) : base;
    timer.current = setTimeout(async () => {
      await load();
      schedule();
    }, delay);
  }, [fast, load]);

  const refresh = useCallback(() => {
    void load().then(schedule);
  }, [load, schedule]);

  useEffect(() => {
    refresh();
    const onWake = () => {
      if (document.visibilityState === "visible") refresh();
      else clearTimeout(timer.current);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", onWake);
    return () => {
      clearTimeout(timer.current);
      inflight.current?.abort();
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", onWake);
    };
  }, [refresh]);

  return { ...state, refresh };
}
