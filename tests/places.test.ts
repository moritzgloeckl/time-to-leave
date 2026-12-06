import { describe, expect, it } from "vitest";
import { nearestPlace, type StopCoords } from "@/lib/places";
import type { Trip } from "@/lib/types";

const leg = (stopId: number) => ({ stopId, lineId: 1, lineName: "D", stationName: "", towards: "", walkMinutes: 3 });
const places: Trip[] = [
  { id: "home", name: "Zuhause", icon: "home", legs: [leg(1), leg(2)] },
  { id: "work", name: "Arbeit", icon: "work", legs: [leg(3)] },
];
// Westbahnhof and Burggasse-Stadthalle for home, Schwedenplatz ~3.5 km away for work.
const coords: StopCoords = { 1: [48.1967, 16.3377], 2: [48.2035, 16.3375], 3: [48.2118, 16.3779] };

describe("nearestPlace", () => {
  it("picks the start point whose station is close", () => {
    expect(nearestPlace(places, coords, 48.1975, 16.3390)).toBe("home");
    expect(nearestPlace(places, coords, 48.2122, 16.3770)).toBe("work");
  });

  it("uses the nearest station of a start point", () => {
    expect(nearestPlace(places, coords, 48.2040, 16.3380)).toBe("home");
  });

  it("keeps the current choice when far from every start point", () => {
    expect(nearestPlace(places, coords, 48.3000, 16.5000)).toBeUndefined();
  });

  it("keeps the current choice when two start points are about equally close", () => {
    const close: StopCoords = { 1: [48.2000, 16.3000], 2: [48.2000, 16.3000], 3: [48.2010, 16.3000] };
    expect(nearestPlace(places, close, 48.2005, 16.3000)).toBeUndefined();
  });

  it("ignores stops without coordinates", () => {
    expect(nearestPlace(places, { 3: coords[3] }, 48.1975, 16.3390)).toBeUndefined();
  });
});
