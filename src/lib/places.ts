import type { Trip } from "./types";
import { distanceM } from "./geo";

/** Coordinates per stop id: [lat, lon]. */
export type StopCoords = Record<number, [number, number]>;

/** Only switch when you are this close to a start point's station… */
export const MAX_DISTANCE_M = 1500;
/** …and clearly closer to it than to any other start point. */
export const MIN_MARGIN_M = 300;

/**
 * The start point you are at, judged by the distance to its nearest station.
 * Returns undefined when you are far from all of them or it is not clear which one.
 */
export function nearestPlace(places: Trip[], coords: StopCoords, lat: number, lon: number): string | undefined {
  const ranked = places
    .map((p) => {
      let best = Infinity;
      for (const l of p.legs) {
        const c = coords[l.stopId];
        if (c) best = Math.min(best, distanceM(lat, lon, c[0], c[1]));
      }
      return { id: p.id, d: best };
    })
    .filter((x) => Number.isFinite(x.d))
    .sort((a, b) => a.d - b.d);
  const [first, second] = ranked;
  if (!first || first.d > MAX_DISTANCE_M) return undefined;
  if (second && second.d - first.d < MIN_MARGIN_M) return undefined;
  return first.id;
}
