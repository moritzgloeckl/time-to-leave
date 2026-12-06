"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadNetwork } from "./useNetwork";
import { nearestPlace, type StopCoords } from "@/lib/places";
import type { Trip } from "@/lib/types";

const COORDS_KEY = "ttl.stopcoords.v1";
/** Look again after the app was in the background at least this long. */
const RECHECK_AFTER_MS = 3 * 60_000;

function readCoords(): StopCoords {
  try {
    return JSON.parse(localStorage.getItem(COORDS_KEY) ?? "{}") as StopCoords;
  } catch {
    return {};
  }
}

/** Station coordinates for all stops of the start points, from the network data (cached on the device). */
async function coordsFor(places: Trip[]): Promise<StopCoords> {
  const coords = readCoords();
  const stopIds = [...new Set(places.flatMap((p) => p.legs.map((l) => l.stopId)))];
  if (stopIds.every((id) => coords[id])) return coords;
  const network = await loadNetwork();
  const wanted = new Set(stopIds);
  for (const s of network.stations) {
    for (const pl of s.platforms) if (wanted.has(pl.stopId)) coords[pl.stopId] = [s.lat, s.lon];
  }
  try {
    localStorage.setItem(COORDS_KEY, JSON.stringify(coords));
  } catch {
    /* ignore */
  }
  return coords;
}

export function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      maximumAge: 2 * 60_000,
      timeout: 10_000,
    }),
  );
}

/**
 * Picks the start point you are near when the app opens (and when it comes back after a while).
 * Returns the id it picked, so the screen can say why the start point changed.
 */
export function useAutoPlace({
  places,
  enabled,
  paused,
  selectedId,
  onPick,
}: {
  places: Trip[];
  enabled: boolean;
  /** Don't switch while a reminder or walk is running. */
  paused: boolean;
  selectedId: string | undefined;
  onPick: (id: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const hiddenAt = useRef<number | null>(null);
  const latest = useRef({ places, paused, selectedId, onPick });
  useEffect(() => {
    latest.current = { places, paused, selectedId, onPick };
  });

  const check = useCallback(async () => {
    const { places, paused } = latest.current;
    if (paused || places.length < 2 || !("geolocation" in navigator)) return;
    try {
      const [coords, pos] = await Promise.all([coordsFor(places), currentPosition()]);
      const id = nearestPlace(places, coords, pos.coords.latitude, pos.coords.longitude);
      const now = latest.current;
      if (!id || now.paused || id === now.selectedId) return;
      now.onPick(id);
      setPicked(id);
    } catch {
      /* no permission, no signal or no network data – keep the current start point */
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void check();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > RECHECK_AFTER_MS) void check();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [enabled, check]);

  return { picked, clearPicked: () => setPicked(null) };
}
