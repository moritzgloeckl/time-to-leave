import type { DeparturesResponse, Disruption, LiveDeparture, LiveLine } from "../types";

const MONITOR_URL = "https://www.wienerlinien.at/ogd_realtime/monitor";
/** Shared cache so many clients polling the same stops cause only one upstream call. */
const CACHE_TTL_MS = 10_000;
export const MAX_STOPS = 30;

/* eslint-disable @typescript-eslint/no-explicit-any */

export function parseMonitorResponse(json: any, fetchedAt: number): DeparturesResponse {
  const monitors: any[] = json?.data?.monitors ?? [];
  const lines: LiveLine[] = [];
  for (const monitor of monitors) {
    const props = monitor?.locationStop?.properties ?? {};
    const stopId = Number(props?.attributes?.rbl);
    if (!Number.isFinite(stopId)) continue;
    for (const line of monitor?.lines ?? []) {
      const rawDeps: any[] = line?.departures?.departure ?? [];
      const departures: LiveDeparture[] = [];
      for (const dep of rawDeps) {
        const t = dep?.departureTime ?? {};
        const time: string | undefined = t.timeReal ?? t.timePlanned;
        if (!time) continue;
        departures.push({
          time,
          planned: t.timePlanned ?? time,
          realtime: Boolean(t.timeReal),
          towards: String(dep?.vehicle?.towards ?? line?.towards ?? "").trim(),
          barrierFree: Boolean(dep?.vehicle?.barrierFree ?? line?.barrierFree),
        });
      }
      departures.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
      const lineId = Number(line?.lineId ?? rawDeps[0]?.vehicle?.linienId);
      lines.push({
        stopId,
        lineId: Number.isFinite(lineId) ? lineId : -1,
        name: String(line?.name ?? ""),
        towards: String(line?.towards ?? "").trim(),
        stopName: String(props?.title ?? ""),
        trafficjam: Boolean(line?.trafficjam),
        departures,
      });
    }
  }

  const disruptions: Disruption[] = (json?.data?.trafficInfos ?? []).map((info: any) => ({
    id: String(info?.name ?? info?.refTrafficInfoCategoryId ?? Math.random()),
    title: String(info?.title ?? "Disruption"),
    description: String(info?.description ?? ""),
    lines: (info?.relatedLines ?? []).map(String),
    stopIds: (info?.relatedStops ?? []).map(Number).filter(Number.isFinite),
  }));

  return {
    serverTime: json?.message?.serverTime ?? null,
    fetchedAt,
    lines,
    disruptions,
  };
}

/* eslint-enable @typescript-eslint/no-explicit-any */

interface CacheEntry {
  at: number;
  promise: Promise<DeparturesResponse>;
}

const cache = new Map<string, CacheEntry>();

async function fetchUpstream(stopIds: number[]): Promise<DeparturesResponse> {
  const params = new URLSearchParams();
  for (const id of stopIds) params.append("stopId", String(id));
  params.append("activateTrafficInfo", "stoerungkurz");
  params.append("activateTrafficInfo", "stoerunglang");
  const res = await fetch(`${MONITOR_URL}?${params}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Wiener Linien responded with ${res.status}`);
  const json = await res.json();
  const code = json?.message?.messageCode;
  // 1 = OK. 322 = "no data" which simply means nothing departs right now.
  if (code !== undefined && code !== 1 && code !== 322) {
    throw new Error(`Wiener Linien error ${code}: ${json?.message?.value ?? "unknown"}`);
  }
  return parseMonitorResponse(json, Date.now());
}

export function getDepartures(stopIds: number[]): Promise<DeparturesResponse> {
  const ids = [...new Set(stopIds)].sort((a, b) => a - b);
  const key = ids.join(",");
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.promise;

  const promise = fetchUpstream(ids);
  cache.set(key, { at: now, promise });
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  // Keep the cache small.
  if (cache.size > 500) {
    for (const [k, v] of cache) if (now - v.at > CACHE_TTL_MS) cache.delete(k);
  }
  return promise;
}

export function parseStopIds(raw: string | null): number[] | null {
  if (!raw) return null;
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
  if (!ids.length || ids.length > MAX_STOPS) return null;
  if (!ids.every((n) => Number.isInteger(n) && n > 0 && n < 1e7)) return null;
  return ids;
}
