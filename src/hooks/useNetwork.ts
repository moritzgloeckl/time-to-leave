"use client";
import { useEffect, useState } from "react";
import { distanceM } from "@/lib/geo";
import { expandNetwork, type NetworkData, type NetworkStation, type NetworkWire } from "@/lib/types";

let cache: Promise<NetworkData> | null = null;

export function loadNetwork(): Promise<NetworkData> {
  cache ??= fetch("/api/network").then(async (r) => {
    if (!r.ok) throw new Error("Stationen konnten nicht geladen werden");
    return expandNetwork((await r.json()) as NetworkWire);
  });
  cache.catch(() => (cache = null));
  return cache;
}

export function useNetwork() {
  const [data, setData] = useState<NetworkData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadNetwork()
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [attempt]);
  return {
    data,
    error,
    retry: () => {
      setError(null);
      setAttempt((a) => a + 1);
    },
  };
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchStations(stations: NetworkStation[], query: string, limit = 20): NetworkStation[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(" ");
  const scored: { s: NetworkStation; score: number }[] = [];
  for (const s of stations) {
    const name = normalize(s.name);
    if (!words.every((w) => name.includes(w))) continue;
    let score = 3;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (name.split(" ").some((part) => part.startsWith(words[0]))) score = 2;
    scored.push({ s, score: score * 1000 + name.length });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((x) => x.s);
}

/** Rough walking time: streets are ~30 % longer than the straight line, ~75 m per minute. */
export function walkMinutesFor(metres: number): number {
  return Math.max(1, Math.ceil((metres * 1.3) / 75));
}

export { distanceM };
