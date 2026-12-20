"use client";
import { useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, type Leg, type Settings, type Trip, type TripIcon } from "../types";

function safeRead(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function safeWrite(key: string, value: unknown) {
  try {
    if (value === undefined || value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked – keep working in memory */
  }
}

export interface Store<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(cb: () => void): () => void;
  serverValue: T;
}

function createStore<T>(key: string, fallback: T, load: (raw: unknown) => T | undefined): Store<T> {
  let value: T | undefined;
  const listeners = new Set<() => void>();
  const ensure = (): T => {
    if (value === undefined) value = (typeof window !== "undefined" && load(safeRead(key))) || fallback;
    return value;
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      value = load(safeRead(key)) ?? fallback;
      listeners.forEach((l) => l());
    });
  }
  return {
    get: ensure,
    set(next) {
      value = typeof next === "function" ? (next as (p: T) => T)(ensure()) : next;
      safeWrite(key, value);
      listeners.forEach((l) => l());
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    serverValue: fallback,
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.serverValue);
}

/** True once we are rendering on the client with real storage values. */
const noop = () => () => {};
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

// ---------- Trips ----------

const ICONS: TripIcon[] = ["home", "work", "school", "gym", "heart", "star", "shop", "coffee", "pin"];

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 16);
}

function validLeg(l: unknown): l is Leg {
  const x = l as Leg;
  return !!x && Number.isFinite(x.stopId) && Number.isFinite(x.lineId) && typeof x.lineName === "string";
}

export function sanitizeTrips(raw: unknown): Trip[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((t) => t && Array.isArray(t.legs))
    .map((t) => ({
      id: typeof t.id === "string" ? t.id : newId(),
      name: String(t.name ?? "Startpunkt").slice(0, 40),
      icon: ICONS.includes(t.icon) ? t.icon : "pin",
      legs: t.legs.filter(validLeg).map((l: Leg) => ({
        stopId: Number(l.stopId),
        lineId: Number(l.lineId),
        lineName: String(l.lineName),
        stationName: String(l.stationName ?? ""),
        towards: String(l.towards ?? ""),
        walkMinutes: Math.max(0, Math.min(90, Math.round((Number(l.walkMinutes) || 0) * 4) / 4)),
        ...(typeof l.bundle === "string" && l.bundle.trim() ? { bundle: l.bundle.trim().slice(0, 40) } : {}),
      })),
    }))
    .filter((t) => t.legs.length > 0);
}

/** Lines saved by the first version of the app (`userLines`). */
interface LegacyLine {
  line: string;
  lineName: string;
  customName?: string;
  icon?: string;
  station: string;
  directionName: string;
  stopId: string;
  walkingMinutes: string;
}

function migrateLegacy(): Trip[] | undefined {
  const legacy = safeRead("userLines");
  if (!Array.isArray(legacy) || !legacy.length) return undefined;
  const iconMap: Record<string, TripIcon> = { home: "home", work: "work", school: "school", star: "star", heart: "heart" };
  const trips = sanitizeTrips(
    (legacy as LegacyLine[]).map((l) => ({
      id: newId(),
      name: l.customName || `${l.lineName} ${l.station}`,
      icon: iconMap[l.icon ?? ""] ?? "pin",
      legs: [
        {
          stopId: Number(l.stopId),
          lineId: Number(l.line),
          lineName: l.lineName,
          stationName: l.station,
          towards: l.directionName,
          walkMinutes: Number(l.walkingMinutes) || 0,
        },
      ],
    })),
  );
  return trips;
}

/**
 * Start points ("Startpunkte"): a place you leave from, with the lines you use from there.
 * Stored as Trip objects. Earlier versions saved destination-style trips that all started at
 * home, so on first load they are merged into one start point "Zuhause" (old keys stay as backup).
 */
function migrateToPlaces(): Trip[] | undefined {
  const old = sanitizeTrips(safeRead("ttl.trips.v2")) ?? migrateLegacy();
  if (!old?.length) return undefined;
  const seen = new Set<string>();
  const legs: Leg[] = [];
  for (const l of old.flatMap((t) => t.legs)) {
    const k = `${l.stopId}|${l.lineId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    legs.push(l);
  }
  // Keep the first trip's id so walk measurements recorded for it still count.
  const places: Trip[] = [{ id: old[0].id, name: "Zuhause", icon: "home", legs }];
  safeWrite("ttl.places.v1", places);
  return places;
}

export const tripsStore = createStore<Trip[]>("ttl.places.v1", [], (raw) => sanitizeTrips(raw) ?? migrateToPlaces());

export function saveTrip(trip: Trip) {
  tripsStore.set((prev) => {
    const idx = prev.findIndex((t) => t.id === trip.id);
    if (idx === -1) return [...prev, trip];
    const next = [...prev];
    next[idx] = trip;
    return next;
  });
}

export function deleteTrip(id: string) {
  tripsStore.set((prev) => prev.filter((t) => t.id !== id));
}

export function moveTrip(id: string, delta: number) {
  tripsStore.set((prev) => {
    const idx = prev.findIndex((t) => t.id === id);
    const to = idx + delta;
    if (idx === -1 || to < 0 || to >= prev.length) return prev;
    const next = [...prev];
    const [item] = next.splice(idx, 1);
    next.splice(to, 0, item);
    return next;
  });
}

// ---------- Settings ----------

export const settingsStore = createStore<Settings>("ttl.settings.v1", DEFAULT_SETTINGS, (raw) => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Settings>;
  return {
    bufferSeconds: Math.max(0, Math.min(600, Number(r.bufferSeconds ?? DEFAULT_SETTINGS.bufferSeconds))),
    headsUpSeconds: Math.max(0, Math.min(1800, Number(r.headsUpSeconds ?? DEFAULT_SETTINGS.headsUpSeconds))),
    sound: r.sound ?? DEFAULT_SETTINGS.sound,
    autoPlace: typeof r.autoPlace === "boolean" ? r.autoPlace : DEFAULT_SETTINGS.autoPlace,
  };
});

// ---------- Selected trip ----------

export const selectedTripStore = createStore<string | null>("ttl.selected.v1", null, (raw) =>
  typeof raw === "string" ? raw : undefined,
);

/** The line the user tapped on the home screen (`${placeId}|${lineGroupKey}`), or null for the overview. */
export const focusedLineStore = createStore<string | null>("ttl.focus.v1", null, (raw) =>
  typeof raw === "string" ? raw : undefined,
);

/** Small UI memory: how often a line was opened (hides the tap hint), whether auto start point was offered. */
export interface UiMemory {
  lineTaps: number;
  autoPlaceAsked: boolean;
  /** Merge suggestions the user said no to. */
  bundlesDismissed: string[];
}

export const uiStore = createStore<UiMemory>(
  "ttl.ui.v1",
  { lineTaps: 0, autoPlaceAsked: false, bundlesDismissed: [] },
  (raw) => {
    const r = raw as Partial<UiMemory> | null;
    if (!r || typeof r !== "object") return undefined;
    return {
      lineTaps: Number(r.lineTaps) || 0,
      autoPlaceAsked: r.autoPlaceAsked === true,
      bundlesDismissed: Array.isArray(r.bundlesDismissed) ? r.bundlesDismissed.filter((x) => typeof x === "string").slice(-50) : [],
    };
  },
);

// ---------- Active reminder ----------

export interface ActiveReminder {
  id: string;
  tripId: string;
  /** DepartureOption.key */
  optionKey: string;
  stopId: number;
  lineId: number;
  lineName: string;
  towards: string;
  planned: string;
  /** Whether the server will also send push notifications. */
  server: boolean;
  createdAt: number;
  /** When the user tapped "Ich gehe jetzt los" – no more "leave" alerts, only warnings while walking. */
  leftAt?: number;
}

export const reminderStore = createStore<ActiveReminder | null>("ttl.reminder.v1", null, (raw) => {
  const r = raw as ActiveReminder | null;
  if (!r || typeof r.id !== "string" || typeof r.optionKey !== "string") return undefined;
  // Forget reminders for departures long gone.
  if (Date.parse(r.planned) < Date.now() - 15 * 60_000) return undefined;
  return r;
});

// ---------- Sharing ----------

export function encodeTrips(trips: Trip[]): string {
  const json = JSON.stringify(trips.map(({ name, icon, legs }) => ({ name, icon, legs })));
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeTrips(encoded: string): Trip[] | undefined {
  try {
    const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return sanitizeTrips(JSON.parse(new TextDecoder().decode(bytes)))?.map((t) => ({ ...t, id: newId() }));
  } catch {
    return undefined;
  }
}

// ---------- Walk check-in (calibrates walking time and measures real wait) ----------

export interface WalkSession {
  id: string;
  tripId: string;
  stopId: number;
  lineId: number;
  lineName: string;
  towards: string;
  stationName: string;
  planned: string;
  /** Walking time configured for this station when the walk started (seconds). */
  plannedWalkSec: number;
  leftAt: number;
  arrivedAt?: number;
  /** Last known departure time of the vehicle (ms), updated from live data. */
  departureMs: number;
  /** Forecasts seen during the walk, by lead-time bucket in minutes. */
  preds?: Record<number, { p: number; r: 0 | 1 }>;
  /** Whether the forecast was real-time when the walk started. */
  realtime?: boolean;
}

export interface WalkSample {
  /** `${tripId}|${stationName}` */
  k: string;
  walkSec: number;
  t: number;
}

export interface WaitSample {
  k: string;
  lineName: string;
  waitSec: number;
  t: number;
}

export interface WalkLog {
  walks: WalkSample[];
  waits: WaitSample[];
  /** Calibration suggestions the user dismissed: key -> number of samples at that time. */
  dismissed: Record<string, number>;
}

export const walkSessionStore = createStore<WalkSession | null>("ttl.walk.v1", null, (raw) => {
  const r = raw as WalkSession | null;
  if (!r || typeof r.id !== "string" || !Number.isFinite(r.leftAt)) return undefined;
  if (Date.now() - r.leftAt > 90 * 60_000) return undefined;
  return r;
});

export const walkLogStore = createStore<WalkLog>("ttl.walklog.v1", { walks: [], waits: [], dismissed: {} }, (raw) => {
  const r = raw as WalkLog | null;
  if (!r || !Array.isArray(r.walks) || !Array.isArray(r.waits)) return undefined;
  return { walks: r.walks.slice(-300), waits: r.waits.slice(-300), dismissed: r.dismissed ?? {} };
});

export function walkKey(tripId: string, stationName: string) {
  return `${tripId}|${stationName}`;
}

/** Set the walking time of every leg at one station of a trip. */
export function setStationWalk(tripId: string, stationName: string, walkMinutes: number) {
  tripsStore.set((prev) =>
    prev.map((t) =>
      t.id !== tripId ? t : { ...t, legs: t.legs.map((l) => (l.stationName === stationName ? { ...l, walkMinutes } : l)) },
    ),
  );
}
