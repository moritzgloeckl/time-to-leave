"""Access times from POPTIS, the Wiener Linien route descriptions for blind and partially
sighted passengers, as a second source next to the OpenStreetMap table.

POPTIS describes every way from each station exit to each platform, step by step: metres
walked, stairs (in flights), escalators and lifts (with their floors). This script turns
those descriptions into estimated times for a sighted walker and compares them with
src/data/access-times.json.

    python3 poptis.py archive poptis-archive/   # download all routes (~1 h, 1 request/s)
    python3 poptis.py build poptis-archive/     # → poptis.json and COMPARISON.md

The POPTIS website is announced to go offline on 31 Dec 2026. The archive holds the
original pages and is not committed (the texts belong to Wiener Linien); poptis.json only
holds the numbers derived from them.
"""

from __future__ import annotations

import csv
import hashlib
import html
import io
import json
import math
import re
import statistics
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TABLE = ROOT / "src/data/access-times.json"
OUT_JSON = HERE / "poptis.json"
OUT_REPORT = HERE / "COMPARISON.md"
BASE = "https://poptis.wl-barrierefrei.at/"
WL_BASE = "https://www.wienerlinien.at/ogd_realtime/doku/ogd"
UA = {"User-Agent": "time-to-leave access-times (POPTIS archive)"}

# Time model, in seconds. Horizontal walking matches build.py; vertical parts come from
# POPTIS's own counts because it gives flights and lift floors but no escalator lengths.
WALK_MPS = 1.25
FLIGHT_SEC = 7.0  # one flight of ~12 steps with its landing
ESC_FLOOR_STAND = 18.0  # 4.5 m storey = 9 m along a 30° escalator at 0.5 m/s
ESC_FLOOR_WALK = 9.0
ESC_FIXED = 3.0  # stepping on and off
LIFT_FIXED = 35.0  # call, wait, doors
LIFT_FLOOR = 4.0
FLIGHTS = {"einläufig": 1, "zweiläufig": 2, "dreiläufig": 3, "vierläufig": 4, "mehrläufig": 4}
TRANSIT = re.compile(
    r"^(Steig \d|Bus|Straßenbahn|Schienenersatz|ÖBB|Oebb|Gleis|S-Bahn|Regionalbus|Bushaltestelle|Busterminal|"
    r"Wiener Lokalbahn|Lokalbahn|VAL|Ring Tram|N\d|Badner|Taxi|CAT|City Airport|Flughafenbus)"
)


# ---------------------------------------------------------------- archive

def fetch(path: str) -> str:
    url = BASE + urllib.parse.quote(path, safe="/?=&._-")
    for attempt in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode("utf-8", "replace")
        except Exception as err:  # noqa: BLE001 - retry any network error
            print("retry", path, err, file=sys.stderr)
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"could not fetch {path}")


def archive(folder: Path) -> None:
    """Download every exit → platform route plus each exit's position."""
    (folder / "routes").mkdir(parents=True, exist_ok=True)
    index_path = folder / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else []
    done = {r["file"] for r in index}
    stations: dict[str, str] = {}
    for line in ["U1", "U2", "U3", "U4", "U6"]:
        for st in re.findall(rf"index\.php\?id={line}&amp;station=([^']+)'", fetch(f"index.php?id={line}")):
            stations.setdefault(st, line)
        time.sleep(0.6)
    for st, line in stations.items():
        page = fetch(f"index.php?id={line}&station={st}")
        time.sleep(0.6)
        places = re.findall(
            rf"station={re.escape(st)}&von=([^']+)'><span class='station'>([^<]+)</span></a> "
            r"<a href='https://maps.google.com/\?q=([0-9.]+)%2C\+([0-9.]+)'", page)
        for von, name, lat, lon in places:
            name = html.unescape(name).strip()
            if re.match(r"U\d", name):
                continue  # a platform, not a way in
            listing = fetch(f"index.php?id={line}&station={st}&von={von}")
            time.sleep(0.6)
            for href in re.findall(r"href='(stationen/[^']*trip/[^']+\.html)'", listing):
                platform = href.split("___nach___")[-1][:-5].replace("_", " ")
                if not re.match(r"U\d", platform) or href in done:
                    continue
                local = f"routes/{hashlib.sha1(href.encode()).hexdigest()[:16]}.html"
                (folder / local).write_text(fetch(href), encoding="utf-8")
                time.sleep(0.6)
                index.append({"station": st, "exit": name, "exit_pos": [float(lat), float(lon)], "platform": platform, "file": href, "local": local})
                done.add(href)
        index_path.write_text(json.dumps(index, ensure_ascii=False, indent=0))
        print(st, sum(1 for r in index if r["station"] == st), flush=True)
    print("routes:", len(index))


# ---------------------------------------------------------------- parsing

def text_lines(path: Path) -> list[str]:
    t = path.read_text(encoding="utf-8")
    t = re.sub(r"<!--.*?-->|<script.*?</script>|<style.*?</style>", " ", t, flags=re.S)
    lines = (html.unescape(x).strip() for x in re.sub(r"<[^>]+>", "\n", t).split("\n"))
    return [x for x in lines if x and x != "Bild"]


def level_of(s: str) -> int | None:
    m = re.search(r"Niveau (minus|plus)? ?(\d+)", s)
    if not m:
        return None
    return -int(m.group(2)) if m.group(1) == "minus" else int(m.group(2))


def events(block: list[str]) -> list[tuple]:
    """('walk', metres, on_platform) ('stairs', flights) ('esc',) ('lift', from, to)."""
    ev: list[tuple] = []
    boarding = None
    for s in block:
        on_platform = "bis zur Bahnsteigmitte" in s
        for m in re.findall(r"(\d+(?:,\d+)?) Meter", s):
            ev.append(("walk", float(m.replace(",", ".")), on_platform))
        after = s.split("über", 1)[1] if "über" in s else ""
        if "Fahrtreppe" in after:
            ev.append(("esc",))
        elif "Stiege" in after:
            m = re.search(r"(\w+läufig)", after)
            ev.append(("stairs", next((v for k, v in FLIGHTS.items() if m and m.group(1).startswith(k)), 1)))
        elif re.search(r"(einige|wenige|\d+) Stufen", s):
            ev.append(("stairs", 0.3))
        if s.startswith("Lift Niveau"):
            lv = level_of(s)
            if boarding is None:
                boarding = lv
            else:
                ev.append(("lift", boarding, lv))
                boarding = None
    return ev


def split_route(lines: list[str]):
    """Overview text, main route (lines) and alternative routes [(anchor, lines)]."""
    i0 = next((i for i, s in enumerate(lines) if s == "Übersicht" and i > 0 and lines[i - 1] == "Download mp3"), 0)
    wiki = next((i for i in range(i0, len(lines)) if lines[i] == "Wikipedia Link"), None)
    start = wiki + 1 if wiki is not None else next((i for i in range(i0 + 1, len(lines)) if lines[i].startswith("Standort")), None)
    if start is None:
        return None
    end = next((i for i in range(start, len(lines)) if lines[i].startswith("Standort U-Bahnbahnsteig")), len(lines) - 1)
    alts = []
    for i, s in enumerate(lines):
        m = re.match(r"Alternativer Gehweg Wegbeschreibung .*? vo[nm] (.*?) nach ", s)
        if m:
            j = next((k for k in range(i + 1, len(lines)) if lines[k].startswith("Standort U-Bahnbahnsteig")), i)
            alts.append((m.group(1).strip(), lines[i + 1:j + 1]))
    return " ".join(lines[i0:start]), lines[start:end + 1], alts


def seconds(ev: list[tuple], esc_floors: float, walk_on_escalator: bool) -> float:
    """Time until the platform is reached (the walk along it to the middle is left out)."""
    n_esc = sum(1 for e in ev if e[0] == "esc")
    t = 0.0
    for e in ev:
        if e[0] == "walk" and not e[2]:
            t += e[1] / WALK_MPS
        elif e[0] == "stairs":
            t += FLIGHT_SEC * e[1]
        elif e[0] == "esc":
            t += ESC_FIXED + esc_floors / n_esc * (ESC_FLOOR_WALK if walk_on_escalator else ESC_FLOOR_STAND)
        elif e[0] == "lift":
            t += LIFT_FIXED + LIFT_FLOOR * abs((e[2] or 0) - (e[1] or 0))
    return t


WORDS = {"ein": 1, "einem": 1, "zwei": 2, "drei": 3, "vier": 4, "fünf": 5, "sechs": 6}


def estimate(path: Path) -> dict | None:
    parts = split_route(text_lines(path))
    if not parts:
        return None
    overview, main, alts = parts
    main_ev = events(main)
    lifts = [e for e in main_ev if e[0] == "lift"]
    plat_level = lifts[-1][2] if lifts else None
    depths = [WORDS.get(w.lower()) or int(w) for w in re.findall(r"(\w+) Geschoss(?:e|en)? (?:unter|über)", overview) if w.lower() in WORDS or w.isdigit()]

    def esc_floors(ev, vertical):
        stairs = sum(e[1] for e in ev if e[0] == "stairs")
        return max(0.0, vertical - stairs / 2) if any(e[0] == "esc" for e in ev) else 0.0

    candidates = []  # (events, escalator floors) usable without a lift
    lift_sec = None
    if not lifts:
        candidates.append((main_ev, esc_floors(main_ev, max(depths) if depths else sum(e[0] == "esc" for e in main_ev))))
    else:
        lift_sec = seconds(main_ev, 0, True)
        for anchor, block in alts:
            idx = next((i for i, s in enumerate(main) if s.startswith(anchor.rstrip(", "))), None)
            if idx is None:
                continue
            pre, alt = events(main[:idx]), events(block)
            lv = level_of(anchor) or 0
            candidates.append((pre + alt, esc_floors(pre, abs(lv)) + esc_floors(alt, abs((plat_level or 0) - lv))))
    if not candidates:
        candidates.append((main_ev, 0.0))  # only the lift route is described
    best = min(candidates, key=lambda c: seconds(c[0], c[1], True))
    ev, fe = best
    return {
        "walk": round(seconds(ev, fe, True)),
        "stand": round(seconds(ev, fe, False)),
        "lift": None if lift_sec is None else round(lift_sec),
        "metres": round(sum(e[1] for e in ev if e[0] == "walk" and not e[2])),
        "flights": round(sum(e[1] for e in ev if e[0] == "stairs"), 1),
        "escalators": sum(1 for e in ev if e[0] == "esc"),
    }


# ---------------------------------------------------------------- matching to StopIDs

def norm(s: str) -> str:
    s = s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    s = unicodedata.normalize("NFKD", s).replace("_", " ")
    s = re.sub(r"\bbhf\.?\s*|\bbahnhof\s+", "", s)
    s = re.sub(r"\bsankt\b", "st", s)
    s = re.sub(r"\bstr\.?(?=\W|$)", "strasse", s)
    s = re.sub(r"[^a-z0-9]", "", s)
    return {"landstrasse": "mittelandstrasse"}.get(s, s)


def wl_csv(name: str) -> list[dict[str, str]]:
    req = urllib.request.Request(f"{WL_BASE}/wienerlinien-ogd-{name}.csv", headers=UA)
    return list(csv.DictReader(io.StringIO(urllib.request.urlopen(req, timeout=60).read().decode("utf-8-sig")), delimiter=";"))


def stop_ids() -> dict[tuple[str, str], dict[str, str]]:
    """(station, line) → {terminus of the direction: StopID} for every U-Bahn platform."""
    metro = {r["LineID"]: r["LineText"] for r in wl_csv("linien") if r["MeansOfTransport"] == "ptMetro"}
    stops = {r["StopID"]: r for r in wl_csv("haltepunkte")}
    names = {r["DIVA"]: r["PlatformText"] for r in wl_csv("haltestellen")}
    patterns: dict[tuple, list] = defaultdict(list)
    for r in wl_csv("fahrwegverlaeufe"):
        if r["LineID"] in metro and r.get("Direction") and r["StopID"] in stops:
            patterns[(r["LineID"], r["PatternID"], r["Direction"])].append((int(r["StopSeqCount"]), r["StopID"]))
    terminus: dict[tuple, tuple[int, str]] = {}
    for (lid, _, d), seq in patterns.items():
        seq.sort()
        key = (metro[lid], d)
        if key not in terminus or len(seq) > terminus[key][0]:
            terminus[key] = (len(seq), names.get(stops[seq[-1][1]]["DIVA"], ""))
    out: dict[tuple[str, str], dict[str, str]] = defaultdict(dict)
    for (lid, _, d), seq in patterns.items():
        line = metro[lid]
        for _, sid in seq[:-1]:  # you don't board at the last stop
            out[(norm(names.get(stops[sid]["DIVA"], "")), line)][norm(terminus[(line, d)][1])] = sid
    return out


def match(platform: str, station: str, ids) -> list[str]:
    m = re.match(r"(U\d)\b(.*)", platform)
    if not m or "Ankunft" in platform:
        return []
    line, rest = m.group(1), m.group(2)
    by_towards = ids.get((norm(station), line), {})
    towards = re.search(r"Richtung (.+)", rest)
    if towards:
        t = norm(re.sub(r"\b(Abfahrtsbahnsteig|Abfahrtsgleis|Gleis \d+)\b", "", towards.group(1)))
        return [sid for term, sid in by_towards.items() if term[:6] == t[:6] or term.startswith(t) or t.startswith(term)]
    return list(by_towards.values())  # terminus: one way to board


# ---------------------------------------------------------------- build

def dist(a, b) -> float:
    return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))


def build(folder: Path) -> None:
    index = json.loads((folder / "index.json").read_text())
    ids = stop_ids()
    table = json.loads(TABLE.read_text())["stops"]
    out: dict[str, list] = defaultdict(list)
    from_stops: dict[str, list] = defaultdict(list)  # routes from bus/tram/train stops
    unmatched = set()
    for r in index:
        transit = bool(TRANSIT.match(r["exit"]))
        if transit and r["exit"].startswith(("ÖBB", "Oebb", "Gleis", "S-Bahn")):
            continue  # train platforms are not on the street
        sids = match(r["platform"], r["station"], ids)
        if not sids:
            unmatched.add((r["station"], r["platform"]))
            continue
        est = estimate(folder / r["local"])
        if not est:
            continue
        name = re.sub(r"^Vorplatz U-Bahn(zugang|abgang) ", "", r["exit"])
        for sid in sids:
            (from_stops if transit else out)[sid].append([
                round(r["exit_pos"][0], 6), round(r["exit_pos"][1], 6), est["walk"], est["stand"], est["lift"],
                ("Haltestelle " if transit else "") + name, est["metres"], est["flights"], est["escalators"]])
    # A platform POPTIS only describes from bus or tram stops (e.g. Stadlau): those stops are
    # on the street, so they stand in for exits.
    for sid, lst in from_stops.items():
        if sid not in out:
            out[sid] = lst
    for lst in out.values():
        lst.sort(key=lambda x: x[2])
    OUT_JSON.write_text(json.dumps({
        "source": "Derived from POPTIS route descriptions by Wiener Linien (poptis.wl-barrierefrei.at)",
        "model": {"walkMps": WALK_MPS, "flightSec": FLIGHT_SEC, "escalatorFloorStandSec": ESC_FLOOR_STAND,
                  "escalatorFloorWalkSec": ESC_FLOOR_WALK, "liftFixedSec": LIFT_FIXED, "liftFloorSec": LIFT_FLOOR},
        "format": "[lat, lon, sec walking on escalators, sec standing, sec by lift or null, exit, metres, flights, escalators]",
        "stops": dict(sorted(out.items(), key=lambda kv: int(kv[0]))),
    }, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    # Compare with the OSM table, exit by exit (matched by position).
    pairs, poptis_only = [], []
    for sid, lst in out.items():
        osm = table.get(sid)
        for p in lst:
            if not osm:
                poptis_only.append((sid, p, None))
                continue
            near = min(osm["e"], key=lambda o: dist(o[:2], p[:2]))
            d = dist(near[:2], p[:2])
            (pairs if d <= 60 else poptis_only).append((sid, p, near if d <= 60 else None))
    missing_osm = sorted({sid for sid in out if sid not in table}, key=int)
    station_of = {sid: lst[0][5] for sid, lst in out.items()}
    only_poptis = ", ".join(f"{sid} (exit {station_of[sid]})" for sid in missing_osm) or "none"
    diffs = [p[2] - o[2] for _, p, o in pairs]
    absd = sorted(abs(x) for x in diffs)
    lines = [
        "# POPTIS vs. OpenStreetMap access times",
        "",
        "Exit → platform times estimated from the POPTIS route descriptions (`poptis.py`), compared",
        "with the OpenStreetMap table (`build.py`) for the same exit (matched within 60 m) and platform.",
        "",
        f"- POPTIS exit → platform routes used: {sum(len(v) for v in out.values())} for {len(out)} platforms",
        f"- Compared with an OSM entrance: {len(pairs)}",
        f"- Difference POPTIS − OSM (walking on escalators): median {statistics.median(diffs):+.0f} s, "
        f"median absolute {statistics.median(absd):.0f} s",
        f"- Within 20 s: {sum(x <= 20 for x in absd)} · within 30 s: {sum(x <= 30 for x in absd)} · "
        f"within 60 s: {sum(x <= 60 for x in absd)} · more than 60 s apart: {sum(x > 60 for x in absd)}",
        f"- POPTIS exits with no OSM entrance within 60 m: {len(poptis_only)}",
        f"- Platforms only POPTIS covers (StopID): {only_poptis}",
        f"- POPTIS platforms not matched to a StopID: {len(unmatched)}"
        + (f" ({'; '.join(f'{a} – {b}' for a, b in sorted(unmatched))})" if unmatched else ""),
        "",
        "POPTIS is written for blind passengers: it follows tactile guide lines, prefers lifts and",
        "starts the escalator route at the lift, so it tends to be somewhat longer than the direct",
        "way a sighted person takes. Large differences are listed below as places to check.",
        "",
        "## More than 60 s apart",
        "",
        "| Station | StopID | Exit (POPTIS) | POPTIS | OSM | Entrance (OSM) |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for sid, p, o in sorted(pairs, key=lambda x: -abs(x[1][2] - x[2][2])):
        if abs(p[2] - o[2]) <= 60:
            break
        lines.append(f"| {table[sid]['station']} | {sid} | {p[5]} | {p[2]} / {p[3]} s | {o[2]} / {o[3]} s | {o[4]} |")
    lines += ["", "## POPTIS exits without an OSM entrance nearby", "",
              "| Station | StopID | Exit | POPTIS |", "| --- | --- | --- | --- |"]
    for sid, p, _ in sorted(poptis_only, key=lambda x: (table.get(x[0], {}).get("station", ""), x[0])):
        lines.append(f"| {table.get(sid, {}).get('station', '?')} | {sid} | {p[5]} | {p[2]} / {p[3]} s |")
    OUT_REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[5:13]))


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("archive", "build"):
        sys.exit(__doc__)
    (archive if sys.argv[1] == "archive" else build)(Path(sys.argv[2]))
