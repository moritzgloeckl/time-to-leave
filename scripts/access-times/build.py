"""Build the U-Bahn access-time table: how long it takes from each station entrance
down (or up) to each platform, with stairs, escalators and elevators.

Usage:
    pip install osmium
    curl -LO https://download.bbbike.org/osm/bbbike/Wien/Wien.osm.pbf
    python3 build.py Wien.osm.pbf

Writes src/data/access-times.json and scripts/access-times/REPORT.md.

How it works
  * Wiener Linien open data lists every U-Bahn platform (StopID per line and direction).
  * In OpenStreetMap the stop positions of the Vienna U-Bahn carry the Wiener Linien
    StopID as `ref` and the floor as `level`, so each StopID maps to an exact point.
  * The platform way at that floor next to the stop position is the target. From it a
    Dijkstra search runs backwards over the indoor footpaths, stairs, escalators and
    elevators to every `railway=subway_entrance` it reaches. Where a station has no
    mapped entrances, the nearest ordinary street is used instead.
  * Costs per segment are below (horizontal length / speed). Escalators are computed
    twice: standing still and walking up or down them.
"""

from __future__ import annotations

import csv
import heapq
import io
import json
import math
import statistics
import sys
import urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "src/data/access-times.json"
OUT_REPORT = Path(__file__).resolve().parent / "REPORT.md"
WL_BASE = "https://www.wienerlinien.at/ogd_realtime/doku/ogd"

# Horizontal speeds in m/s. OSM lengths are horizontal, so stairs and escalators are
# slower per horizontal metre than their real speed along the slope.
WALK = 1.25  # 75 m/min, the app's default walking pace
STEPS = 0.55  # ~0.5 s per step, down or up
ESCALATOR_STAND = 0.43  # 0.5 m/s along a 30° slope
ESCALATOR_WALK = 0.95  # walking on a moving escalator
ELEVATOR_SEC = 60  # waiting + ride + doors, per elevator used
MIN_SEC_PER_FLOOR = 12  # floor for times OSM makes too short (entrance drawn at the platform)
MAX_SEC = 900  # search limit from a platform
STATION_RADIUS_M = 450  # OSM data kept around each stop position
ENTRANCE_RADIUS_M = 400  # entrances considered for a platform
PLATFORM_MATCH_M = 30  # platform way must come this close to the stop position
PLATFORM_SAME_M = 3  # platforms within this much of the nearest one count as the same side
PLATFORM_FOOTWAY_M = 6  # footpath nodes this close to the platform outline are on it

WALKABLE_HIGHWAYS = {
    "footway", "path", "pedestrian", "steps", "corridor", "platform", "living_street",
    "residential", "service", "unclassified", "tertiary", "secondary", "primary",
    "cycleway", "track", "elevator", "tertiary_link", "secondary_link", "primary_link",
}
EARTH_R = 6371000.0


def dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    x = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(x))


def dist_to_line(p: tuple[float, float], line: list[tuple[float, float]]) -> float:
    """Distance in metres from a point to a polyline (local flat projection)."""
    kx = 111320 * math.cos(math.radians(p[0]))
    ky = 110540
    px, py = 0.0, 0.0
    best = math.inf
    pts = [((q[1] - p[1]) * kx, (q[0] - p[0]) * ky) for q in line]
    if len(pts) == 1:
        return math.hypot(*pts[0])
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        u = 0.0 if L == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
        best = min(best, math.hypot(ax + u * dx - px, ay + u * dy - py))
    return best


def parse_level(v: str | None) -> float | None:
    if v is None:
        return None
    try:
        return float(v.split(";")[0])
    except ValueError:
        return None


def parse_levels(v: str | None) -> set[float | None]:
    """All floors a way is on: "-1;0" → {-1, 0}; no tag → {None}."""
    if not v:
        return {None}
    out: set[float | None] = set()
    for part in v.split(";"):
        try:
            out.add(float(part))
        except ValueError:
            out.add(None)
    return out


def read_wl_csv(name: str) -> list[dict[str, str]]:
    req = urllib.request.Request(f"{WL_BASE}/wienerlinien-ogd-{name}.csv", headers={"User-Agent": "time-to-leave access-times"})
    text = urllib.request.urlopen(req, timeout=60).read().decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def load_wl() -> tuple[dict[str, dict], dict[str, str]]:
    """U-Bahn platforms: StopID → {lines, station DIVA}, and DIVA → station name."""
    metro = {r["LineID"]: r["LineText"] for r in read_wl_csv("linien") if r["MeansOfTransport"] == "ptMetro"}
    stops = {r["StopID"]: r for r in read_wl_csv("haltepunkte")}
    names = {r["DIVA"]: r["PlatformText"] for r in read_wl_csv("haltestellen")}
    platforms: dict[str, dict] = {}
    for r in read_wl_csv("fahrwegverlaeufe"):
        if r["LineID"] in metro and r["StopID"] in stops and r.get("Direction"):
            p = platforms.setdefault(r["StopID"], {"lines": set(), "diva": stops[r["StopID"]]["DIVA"]})
            p["lines"].add(f"{metro[r['LineID']]}/{r['Direction']}")
    return platforms, names


class Collector(osmium.SimpleHandler):
    """First pass: stop positions (by ref) and entrances anywhere in the file."""

    def __init__(self, refs: set[str]):
        super().__init__()
        self.refs = refs
        self.stops: dict[str, dict] = {}
        self.entrances: dict[int, dict] = {}
        # Platforms mapped as multipolygons: outline way id → floor of the platform.
        self.platform_members: dict[int, float | None] = {}
        self.platform_relation: dict[int, int] = {}  # outline way id → relation id

    def relation(self, r):
        t = r.tags
        if t.get("type") == "multipolygon" and (t.get("railway") == "platform" or t.get("public_transport") == "platform"):
            for m in r.members:
                if m.type == "w":
                    self.platform_members[m.ref] = parse_level(t.get("level"))
                    self.platform_relation[m.ref] = r.id

    def node(self, n):
        t = n.tags
        if t.get("public_transport") == "stop_position" and "ref" in t:
            for ref in t["ref"].split(";"):
                ref = ref.strip()
                if ref in self.refs:
                    self.stops[ref] = {"id": n.id, "pos": (n.location.lat, n.location.lon), "level": parse_level(t.get("level"))}
        if t.get("railway") == "subway_entrance":
            self.entrances[n.id] = {
                "pos": (n.location.lat, n.location.lon),
                "name": t.get("name") or t.get("ref") or "",
                "level": parse_level(t.get("level")) or 0.0,
            }


class GraphBuilder(osmium.SimpleHandler):
    """Second pass: walkable ways near the stations, as a directed graph."""

    def __init__(self, centres: list[tuple[float, float]], platform_members: dict[int, float | None], platform_relation: dict[int, int]):
        super().__init__()
        self.centres = centres
        self.platform_members = platform_members
        self.platform_relation = platform_relation
        # Coarse grid of station centres for a fast "is this near a station" test.
        self.cells: set[tuple[int, int]] = set()
        for la, lo in centres:
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    self.cells.add((int(la / 0.004) + dy, int(lo / 0.006) + dx))
        self.pos: dict[int, tuple[float, float]] = {}
        # node → list of (neighbour, cost_walk, cost_stand) for travel node → neighbour
        self.edges: dict[int, list[tuple[int, float, float]]] = defaultdict(list)
        self.elevators: set[int] = set()
        self.outdoor: set[int] = set()  # nodes on ordinary streets (fallback "entrances")
        # Floors of the ways through each node; None marks a way without a level tag.
        self.node_levels: dict[int, set[float | None]] = defaultdict(set)
        self.platforms: list[dict] = []
        self.stats = defaultdict(int)

    def near(self, la: float, lo: float) -> bool:
        if (int(la / 0.004), int(lo / 0.006)) not in self.cells:
            return False
        return any(dist((la, lo), c) <= STATION_RADIUS_M for c in self.centres)

    def node(self, n):
        if n.tags.get("highway") == "elevator":
            self.elevators.add(n.id)

    def way(self, w):
        t = w.tags
        hw = t.get("highway")
        is_platform = t.get("railway") == "platform" or (t.get("public_transport") == "platform" and hw is None)
        member_level = self.platform_members.get(w.id, "none")
        if member_level != "none":
            # Outline of a multipolygon platform: walkable, at the platform's floor.
            is_platform, t = True, {**dict(t), "level": t.get("level") or ("" if member_level is None else f"{member_level:g}")}
            hw = t.get("highway")
        if hw not in WALKABLE_HIGHWAYS and not is_platform:
            return
        if t.get("foot") == "no" or (t.get("access") in ("no", "private") and t.get("foot") not in ("yes", "designated")):
            return
        try:
            nodes = [(nd.ref, nd.location.lat, nd.location.lon) for nd in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(nodes) < 2 or not any(self.near(la, lo) for _, la, lo in nodes[:: max(1, len(nodes) // 6)] + [nodes[-1]]):
            return
        level = parse_level(t.get("level") or None)
        levels = parse_levels(t.get("level") or None)
        if is_platform or hw == "platform":
            self.platforms.append({
                "nodes": [n for n, _, _ in nodes],
                "level": level,
                # One platform can be several outline ways of a multipolygon.
                "group": ("r", self.platform_relation[w.id]) if w.id in self.platform_relation else ("w", w.id),
            })
        conveying = t.get("conveying")
        kind = "escalator" if conveying and conveying != "no" else ("steps" if hw == "steps" else "walk")
        self.stats[kind] += 1
        # Which directions are allowed: escalators that run one way only.
        fwd = back = True
        if kind == "escalator" and conveying in ("forward", "backward"):
            fwd, back = conveying == "forward", conveying == "backward"
        if t.get("oneway") == "yes" and hw in ("footway", "steps", "corridor") and kind != "escalator":
            back = False
        outdoor = (
            kind == "walk"
            and not is_platform
            and hw not in ("corridor", "platform", "elevator")
            and t.get("tunnel") not in ("yes",)
            and t.get("indoor") in (None, "no")
            and t.get("covered") not in ("yes",)
            and (level is None or level == 0)
            and t.get("bridge") is None
        )
        for (a, la, lo), (b, lb, lob) in zip(nodes, nodes[1:]):
            self.pos[a], self.pos[b] = (la, lo), (lb, lob)
            self.node_levels[a].update(levels)
            self.node_levels[b].update(levels)
            d = dist((la, lo), (lb, lob))
            if kind == "walk":
                cw = cs = d / WALK
            elif kind == "steps":
                cw = cs = d / STEPS
            else:
                cw, cs = d / ESCALATOR_WALK, d / ESCALATOR_STAND
            if fwd:
                self.edges[a].append((b, cw, cs))
            if back:
                self.edges[b].append((a, cw, cs))
            if outdoor:
                self.outdoor.update((a, b))


def reverse_graph(edges: dict[int, list[tuple[int, float, float]]]) -> dict[int, list[tuple[int, float, float]]]:
    rev: dict[int, list[tuple[int, float, float]]] = defaultdict(list)
    for a, lst in edges.items():
        for b, cw, cs in lst:
            rev[b].append((a, cw, cs))
    return rev


def search(rev, elevators: set[int], targets: list[int], which: int) -> tuple[dict[int, float], dict[int, int]]:
    """Cost from every node to the nearest target (Dijkstra on the reversed graph).

    `which` selects the cost: 1 = walking on escalators, 2 = standing on them.
    """
    best: dict[int, float] = {}
    parent: dict[int, int] = {}
    heap = [(0.0, t, t) for t in targets]
    while heap:
        c, n, p = heapq.heappop(heap)
        if n in best or c > MAX_SEC:
            continue
        best[n] = c
        parent[n] = p
        for m, *costs in rev.get(n, ()):
            if m in best:
                continue
            nc = c + costs[which - 1]
            if m in elevators or n in elevators:
                nc += ELEVATOR_SEC / 2
            heapq.heappush(heap, (nc, m, n))
    return best, parent


def path_hits_other_entrance(node: int, parent: dict[int, int], entrance_ids: set[int]) -> bool:
    """True if the way from this entrance to the platform leads through another entrance,
    i.e. it walks along the street to a different entrance first."""
    n = parent.get(node)
    while n is not None and parent.get(n) != n:
        if n in entrance_ids:
            return True
        n = parent.get(n)
    return False


def main(pbf: str) -> None:
    platforms, station_names = load_wl()
    print(f"Wiener Linien: {len(platforms)} U-Bahn platforms")

    col = Collector(set(platforms))
    col.apply_file(pbf)
    print(f"OSM: {len(col.stops)} stop positions matched, {len(col.entrances)} subway entrances")

    gb = GraphBuilder([s["pos"] for s in col.stops.values()], col.platform_members, col.platform_relation)
    gb.apply_file(pbf, locations=True)
    rev = reverse_graph(gb.edges)
    print(f"Graph: {len(gb.pos)} nodes, {dict(gb.stats)}, {len(gb.platforms)} platform ways, {len(gb.elevators)} elevators")

    out: dict[str, dict] = {}
    report_rows = []
    for stop_id in sorted(platforms, key=int):
        info = platforms[stop_id]
        station = station_names.get(info["diva"], "?")
        lines = ", ".join(sorted(info["lines"]))
        sp = col.stops.get(stop_id)
        row = {"stop": stop_id, "station": station, "lines": lines, "level": None, "status": "", "entrances": [], "floored": False}
        report_rows.append(row)
        if not sp:
            row["status"] = "no OSM stop position"
            continue
        row["level"] = sp["level"]

        # Platforms at the stop's floor next to the stop position, grouped per platform.
        groups: dict[tuple, dict] = {}
        for p in gb.platforms:
            pts = [gb.pos[n] for n in p["nodes"] if n in gb.pos]
            if not pts:
                continue
            if sp["level"] is not None and p["level"] is not None and p["level"] != sp["level"]:
                continue
            g = groups.setdefault(p["group"], {"d": math.inf, "ways": [], "rank": 1})
            g["d"] = min(g["d"], dist_to_line(sp["pos"], pts))
            g["ways"].append((p["nodes"], pts))
            # Prefer an exact level match over an untagged platform.
            if sp["level"] is not None and p["level"] == sp["level"]:
                g["rank"] = 0
        near = [g for g in groups.values() if g["d"] <= PLATFORM_MATCH_M]
        if not near:
            row["status"] = "no platform way"
            continue
        best_rank = min(g["rank"] for g in near)
        d0 = min(g["d"] for g in near if g["rank"] == best_rank)
        # Only the platform beside this track: with two side platforms the other one is
        # across the tracks, a few metres further away.
        # First only the platform beside this track; if that part of the map is not
        # connected, fall back to every platform at this floor next to the stop.
        found: list = []
        for strict in (True, False):
            chosen = [g for g in near if g["rank"] == best_rank and (not strict or g["d"] <= d0 + PLATFORM_SAME_M)]
            others = [g for g in near if g not in chosen]
            target_set = {n for g in chosen for nodes, _ in g["ways"] for n in nodes if n in gb.edges or n in rev}
            if sp["level"] is not None:
                # Footpaths drawn on this platform: same floor, close to its outline and
                # closer to it than to any other platform.
                def gdist(q, gs):
                    return min((dist_to_line(q, pts) for g in gs for _, pts in g["ways"]), default=math.inf)

                for n, lv in gb.node_levels.items():
                    if lv != {sp["level"]} or dist(gb.pos[n], sp["pos"]) > PLATFORM_MATCH_M:
                        continue
                    dc = gdist(gb.pos[n], chosen)
                    if not strict or (dc <= PLATFORM_FOOTWAY_M and dc < gdist(gb.pos[n], others)):
                        target_set.add(n)
            # An entrance is never part of the platform, even where it is drawn on it.
            target_set -= set(col.entrances)
            targets = sorted(target_set)
            if not targets:
                row["status"] = "platform not connected"
                continue

            walk, parent = search(rev, gb.elevators, targets, 1)
            stand, _ = search(rev, gb.elevators, targets, 2)

            near_entrances = {eid: e for eid, e in col.entrances.items() if dist(e["pos"], sp["pos"]) <= ENTRANCE_RADIUS_M}
            ids = set(near_entrances)
            found = []
            for eid, e in near_entrances.items():
                if eid in walk and eid in stand and not path_hits_other_entrance(eid, parent, ids):
                    floor = MIN_SEC_PER_FLOOR * abs((sp["level"] or 0.0) - e["level"])
                    w, s_ = max(walk[eid], floor), max(stand[eid], floor)
                    if w > walk[eid]:
                        row["floored"] = True
                    found.append((w, s_, e["pos"], e["name"], "entrance"))
            kind = "entrances"
            if not found:
                # No mapped entrance reaches this platform: use the closest ordinary street.
                street = [(walk[n], n) for n in gb.outdoor if n in walk and n not in targets]
                if street:
                    c, n = min(street)
                    found = [(c, stand.get(n, c), gb.pos[n], "", "street")]
                    kind = "street"
            if found:
                break
            row["status"] = "no route to street"
        if not found:
            continue
        found.sort()
        row["status"] = kind
        if not strict:
            row["status"] += " · matched loosely: may be the platform across the tracks"
        row["entrances"] = found
        out[stop_id] = {
            "station": station,
            "lines": sorted(info["lines"]),
            "level": sp["level"],
            "from": kind,
            # [lat, lon, seconds walking on escalators, seconds standing on them, name]
            "e": [[round(p[0], 6), round(p[1], 6), round(w), round(s), name] for w, s, p, name, _ in found],
        }

    for row in report_rows:
        if row["floored"]:
            row["status"] += f" · raised to {MIN_SEC_PER_FLOOR} s per floor for at least one entrance"
        if row["status"].startswith("street"):
            row["status"] += " · low confidence: no mapped entrance"

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated": date.today().isoformat(),
        "source": "© OpenStreetMap contributors (ODbL) · Wiener Linien open data (CC BY 4.0)",
        "license": "ODbL-1.0",
        "model": {"walkMps": WALK, "stepsMps": STEPS, "escalatorStandMps": ESCALATOR_STAND, "escalatorWalkMps": ESCALATOR_WALK, "elevatorSec": ELEVATOR_SEC},
        "stops": out,
    }
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    write_report(report_rows, payload)
    print(f"Wrote {OUT_JSON.relative_to(ROOT)} ({len(out)} platforms) and {OUT_REPORT.relative_to(ROOT)}")


def write_report(rows: list[dict], payload: dict) -> None:
    by_status = defaultdict(int)
    for r in rows:
        by_status[r["status"].split(" · ")[0]] += 1
    flagged = [r for r in rows if r["floored"]]
    ok = [r for r in rows if r["entrances"]]
    fastest = [r["entrances"][0][0] for r in ok]
    lines = [
        "# U-Bahn access times – build report",
        "",
        f"Generated {payload['generated']} from OpenStreetMap and Wiener Linien open data by `build.py`.",
        "",
        f"- Platforms (StopID per line and direction): {len(rows)}",
        f"- Routed from mapped entrances: {by_status['entrances']}",
        f"- Routed from the nearest street (no mapped entrance reaches the platform): {by_status['street']}",
        f"- Not routed: {sum(v for k, v in by_status.items() if k not in ('entrances', 'street'))}"
        + "".join(f" · {k}: {v}" for k, v in sorted(by_status.items()) if k not in ("entrances", "street")),
        f"- Raised to the minimum of {MIN_SEC_PER_FLOOR} s per floor for at least one entrance (OSM too short): {len(flagged)}",
        f"- Fastest entrance → platform, median over platforms: {round(statistics.median(fastest)) if fastest else '–'} s",
        "",
        "Times are from the fastest entrance, walking on escalators / standing on them.",
        "",
        "| Station | Lines | StopID | Level | Fastest | From | Entrances | Note |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in sorted(rows, key=lambda r: (r["station"], r["lines"])):
        lvl = "" if r["level"] is None else f"{r['level']:g}"
        if r["entrances"]:
            w, s, _, name, _ = r["entrances"][0]
            fastest_s = f"{round(w)} / {round(s)} s"
            src = name or ("street" if r["status"].startswith("street") else "entrance")
        else:
            fastest_s, src = "–", "–"
        note = r["status"].split(" · ", 1)[1] if " · " in r["status"] else ("" if r["entrances"] else r["status"])
        lines.append(f"| {r['station']} | {r['lines']} | {r['stop']} | {lvl} | {fastest_s} | {src} | {len(r['entrances'])} | {note} |")
    OUT_REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
