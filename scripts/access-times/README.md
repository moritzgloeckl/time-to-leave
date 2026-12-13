# U-Bahn access times

How long it takes from each U-Bahn entrance down (or up) to each platform: stairs,
escalators, passages and elevators included. The result is `src/data/access-times.json`.
The app does not use it yet. It is the groundwork for exact walking times that split into
"street to entrance" (from routing) and "entrance to platform" (from this table).

```bash
cd scripts/access-times
pip install osmium
curl -LO https://download.bbbike.org/osm/bbbike/Wien/Wien.osm.pbf   # ~100 MB, updated daily
python3 build.py Wien.osm.pbf                                       # ~1 min
```

It writes the table and [`REPORT.md`](REPORT.md), with one row per platform and anything
that needs a look. The Wiener Linien CSVs are downloaded on the fly.

## How it works

1. **Platforms.** Every U-Bahn StopID (one per line and direction) comes from the Wiener
   Linien open data.
2. **Exact position and floor.** In OpenStreetMap, the stop positions of the Vienna U-Bahn
   carry the Wiener Linien StopID as `ref` and their floor as `level`. That joins the two
   datasets exactly: 220 of 222 StopIDs match. The two that don't are terminus arrival
   platforms that you don't board from.
3. **Target.** The platform at that floor next to the stop position: the platform way or
   multipolygon, plus footpaths drawn on it at the same floor.
4. **Search.** A Dijkstra search runs backwards from the platform over the indoor network
   to every `railway=subway_entrance` within 400 m. If the way to an entrance leads through
   another entrance, it runs along the street, so that entrance is dropped. If no mapped
   entrance reaches a platform, the nearest ordinary street is used and marked `"street"`.

Costs per segment (horizontal length ÷ speed):

| Segment | Speed | Note |
| --- | --- | --- |
| Footpath, passage, platform | 1.25 m/s | the app's 75 m/min |
| Stairs | 0.55 m/s | about 0.5 s per step |
| Escalator, standing | 0.43 m/s | 0.5 m/s along a 30° slope |
| Escalator, walking | 0.95 m/s | one-way escalators are respected |
| Elevator | +60 s | waiting, ride and doors |

Every entrance gets at least 12 s per floor between it and the platform. A few entrances
are drawn right at the platform end in OSM, which would otherwise give 0–6 s.

## Format

```jsonc
{
  "generated": "2026-12-13",
  "model": { "walkMps": 1.25, ... },          // the costs above
  "stops": {
    "4111": {                                 // Wiener Linien StopID
      "station": "Stephansplatz",
      "lines": ["U1/1"],                       // line / direction
      "level": -4,                             // OSM floor of the platform
      "from": "entrances",                     // or "street" (no mapped entrance; low confidence)
      // [lat, lon, seconds walking on escalators, seconds standing on them, entrance name]
      "e": [[48.208712, 16.372226, 106, 133, "Stephansplatz"], ...]  // fastest first
    }
  }
}
```

To use it: route from the start point to each entrance, add that entrance's access time,
and take the smallest total.

## Data and license

Built from © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and
[Wiener Linien open data](https://www.wienerlinien.at/open-data) (CC BY 4.0).
`access-times.json` is a derived database of OpenStreetMap data and is therefore licensed
under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
Anything that shows these times in the app must credit OpenStreetMap.

Fixing the map fixes the table: improve the station in OpenStreetMap (levels, escalators
with `conveying=*`, entrances) and run the build again.
