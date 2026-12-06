// ---------- Live data (shape returned by /api/departures) ----------

export interface LiveDeparture {
  /** ISO timestamp of the best known departure time (real-time if available). */
  time: string;
  /** ISO timestamp of the scheduled departure (stable identifier of a trip). */
  planned: string;
  /** True if `time` comes from real-time tracking, false if it is only the timetable. */
  realtime: boolean;
  towards: string;
  barrierFree: boolean;
}

export interface LiveLine {
  stopId: number;
  lineId: number;
  name: string;
  towards: string;
  stopName: string;
  trafficjam: boolean;
  departures: LiveDeparture[];
}

export interface Disruption {
  id: string;
  title: string;
  description: string;
  lines: string[];
  stopIds: number[];
}

export interface DeparturesResponse {
  /** Wiener Linien server time when the data was produced (ISO). */
  serverTime: string | null;
  /** Our server's wall-clock time when the upstream data was fetched (epoch ms). */
  fetchedAt: number;
  lines: LiveLine[];
  disruptions: Disruption[];
  /** How old the (shared, cached) data was when it was sent to the client. */
  ageMs?: number;
}

// ---------- Static network (shape returned by /api/network) ----------

export interface NetworkPlatform {
  stopId: number;
  lineId: number;
  /** Wiener Linien direction id ("1" / "2"). */
  dir: string;
}

export interface NetworkStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  platforms: NetworkPlatform[];
}

export interface NetworkData {
  generatedAt: number;
  /** lineId -> [public name, sort key] */
  lines: Record<string, [string, number]>;
  /** `${lineId}-${dir}` -> terminal stop name */
  towards: Record<string, string>;
  stations: NetworkStation[];
}

// ---------- User configuration (stored on the device) ----------

export interface Leg {
  stopId: number;
  lineId: number;
  lineName: string;
  stationName: string;
  towards: string;
  /** Minutes it takes to walk from the door to this platform. */
  walkMinutes: number;
  /** Shown together with other lines to the same destination, under this name (e.g. "Hietzing"). */
  bundle?: string;
}

export type TripIcon =
  | "home"
  | "work"
  | "school"
  | "gym"
  | "heart"
  | "star"
  | "shop"
  | "coffee"
  | "pin";

export interface Trip {
  id: string;
  name: string;
  icon: TripIcon;
  legs: Leg[];
}

export interface Settings {
  /** How many seconds before departure you want to be standing on the platform. */
  bufferSeconds: number;
  /** Heads-up reminder this many seconds before you have to leave (0 = off). */
  headsUpSeconds: number;
  sound: boolean;
  /** Pick the nearest start point by location when the app opens. */
  autoPlace: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  bufferSeconds: 60,
  headsUpSeconds: 120,
  sound: true,
  autoPlace: false,
};

/** Compact wire format of NetworkData: stations as tuples to keep the download small. */
export interface NetworkWire {
  generatedAt: number;
  lines: NetworkData["lines"];
  towards: NetworkData["towards"];
  /** [id, name, lat, lon, [[stopId, lineId, dir], …]] */
  stations: [string, string, number, number, [number, number, number][]][];
}

export function compactNetwork(n: NetworkData): NetworkWire {
  return {
    generatedAt: n.generatedAt,
    lines: n.lines,
    towards: n.towards,
    stations: n.stations.map((s) => [
      s.id,
      s.name,
      Math.round(s.lat * 1e5) / 1e5,
      Math.round(s.lon * 1e5) / 1e5,
      s.platforms.map((p) => [p.stopId, p.lineId, Number(p.dir)] as [number, number, number]),
    ]),
  };
}

export function expandNetwork(w: NetworkWire): NetworkData {
  return {
    generatedAt: w.generatedAt,
    lines: w.lines,
    towards: w.towards,
    stations: w.stations.map(([id, name, lat, lon, platforms]) => ({
      id,
      name,
      lat,
      lon,
      platforms: platforms.map(([stopId, lineId, dir]) => ({ stopId, lineId, dir: String(dir) })),
    })),
  };
}
