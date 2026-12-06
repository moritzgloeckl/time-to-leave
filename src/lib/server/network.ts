import { parse } from "csv-parse/sync";
import type { NetworkData, NetworkStation } from "../types";

const BASE = "https://www.wienerlinien.at/ogd_realtime/doku/ogd";
const CSV = {
  lines: `${BASE}/wienerlinien-ogd-linien.csv`,
  platforms: `${BASE}/wienerlinien-ogd-haltepunkte.csv`,
  stations: `${BASE}/wienerlinien-ogd-haltestellen.csv`,
  routes: `${BASE}/wienerlinien-ogd-fahrwegverlaeufe.csv`,
};

/** Means of transport with Wiener Linien real-time data that you can wait for at a stop. */
const SUPPORTED_TRANSPORT = new Set(["ptMetro", "ptTram", "ptTramWLB", "ptBusCity", "ptBusNight"]);
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

type Row = Record<string, string>;

function parseCsv(text: string): Row[] {
  return parse(text, {
    columns: true,
    skip_empty_lines: true,
    delimiter: ";",
    trim: true,
    relax_column_count: true,
    bom: true,
  }) as Row[];
}

export interface NetworkCsvs {
  lines: string;
  platforms: string;
  stations: string;
  routes: string;
}

export function buildNetwork(csv: NetworkCsvs): NetworkData {
  const lines: NetworkData["lines"] = {};
  for (const row of parseCsv(csv.lines)) {
    if (!row.LineID || !row.LineText || !SUPPORTED_TRANSPORT.has(row.MeansOfTransport)) continue;
    lines[row.LineID] = [row.LineText, Number(row.SortingHelp) || 9999];
  }

  const stationMeta = new Map<string, { name: string; lat: number; lon: number }>();
  for (const row of parseCsv(csv.stations)) {
    if (!row.DIVA) continue;
    stationMeta.set(row.DIVA, {
      name: row.PlatformText,
      lat: Number(row.Latitude),
      lon: Number(row.Longitude),
    });
  }

  const platformInfo = new Map<string, { diva: string; name: string; lat: number; lon: number }>();
  for (const row of parseCsv(csv.platforms)) {
    if (!row.StopID || !row.DIVA) continue;
    platformInfo.set(row.StopID, {
      diva: row.DIVA,
      name: row.StopText,
      lat: Number(row.Latitude),
      lon: Number(row.Longitude),
    });
  }

  // Group route rows into patterns.
  const patterns = new Map<string, { lineId: string; dir: string; stops: { seq: number; stopId: string }[] }>();
  for (const row of parseCsv(csv.routes)) {
    if (!lines[row.LineID] || !row.StopID || !row.Direction) continue;
    const key = `${row.LineID}|${row.PatternID}`;
    let p = patterns.get(key);
    if (!p) {
      p = { lineId: row.LineID, dir: row.Direction, stops: [] };
      patterns.set(key, p);
    }
    p.stops.push({ seq: Number(row.StopSeqCount), stopId: row.StopID });
  }

  const stationName = (stopId: string) => {
    const info = platformInfo.get(stopId);
    return (info && stationMeta.get(info.diva)?.name) || info?.name || "";
  };

  // A direction is named after the terminus most of its patterns end at
  // (short turns and depot runs are rarer than the main route).
  const terminusVotes = new Map<string, Map<string, number>>();
  const stations = new Map<string, NetworkStation>();
  const seen = new Set<string>();

  for (const p of patterns.values()) {
    p.stops.sort((a, b) => a.seq - b.seq);
    const dirKey = `${p.lineId}-${p.dir}`;
    const last = p.stops[p.stops.length - 1];
    const name = last ? stationName(last.stopId) : "";
    if (name) {
      const votes = terminusVotes.get(dirKey) ?? new Map<string, number>();
      // Weight by length so a full route beats a 2-stop depot run.
      votes.set(name, (votes.get(name) ?? 0) + 1 + p.stops.length / 100);
      terminusVotes.set(dirKey, votes);
    }
    // Every stop except the terminus is a place you can board in this direction.
    for (const { stopId } of p.stops.slice(0, -1)) {
      const info = platformInfo.get(stopId);
      if (!info) continue;
      const dedupe = `${stopId}|${p.lineId}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      let station = stations.get(info.diva);
      if (!station) {
        const meta = stationMeta.get(info.diva);
        station = {
          id: info.diva,
          name: meta?.name || info.name,
          lat: Number.isFinite(meta?.lat) ? meta!.lat : info.lat,
          lon: Number.isFinite(meta?.lon) ? meta!.lon : info.lon,
          platforms: [],
        };
        stations.set(info.diva, station);
      }
      station.platforms.push({ stopId: Number(stopId), lineId: Number(p.lineId), dir: p.dir });
    }
  }

  const towards: NetworkData["towards"] = {};
  for (const [dirKey, votes] of terminusVotes) {
    towards[dirKey] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }

  const stationList = [...stations.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
  return { generatedAt: Date.now(), lines, towards, stations: stationList };
}

let cached: { at: number; promise: Promise<NetworkData> } | null = null;

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
  return res.text();
}

export function getNetwork(): Promise<NetworkData> {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.promise;
  const promise = (async () => {
    const [lines, platforms, stations, routes] = await Promise.all([
      fetchText(CSV.lines),
      fetchText(CSV.platforms),
      fetchText(CSV.stations),
      fetchText(CSV.routes),
    ]);
    return buildNetwork({ lines, platforms, stations, routes });
  })();
  const entry = { at: Date.now(), promise };
  cached = entry;
  promise.catch(() => {
    if (cached === entry) cached = null;
  });
  return promise;
}
