// Polls several stops every 5 s and logs every departure prediction, to study accuracy and disappearance timing.
import fs from "node:fs";
const STOPS = (process.argv[3] || "4205,4210,4109,4120,4625,4604,147,1299,2610,2611,1490").split(",").map(Number); // U2, U1, U6, trams, bus
const out = fs.createWriteStream("log.jsonl", { flags: "a" });
const end = Date.now() + Number(process.argv[2] || 15) * 60_000;
async function tick() {
  const qs = STOPS.map((s) => `stopId=${s}`).join("&");
  const t = Date.now();
  try {
    const r = await fetch(`https://www.wienerlinien.at/ogd_realtime/monitor?${qs}`);
    const j = await r.json();
    const rows = [];
    for (const m of j.data?.monitors ?? []) {
      const stop = m.locationStop.properties.attributes.rbl;
      for (const l of m.lines) for (const d of l.departures.departure) {
        const dt = d.departureTime;
        rows.push([stop, l.name, dt.timePlanned, dt.timeReal ?? null, dt.countdown]);
      }
    }
    out.write(JSON.stringify({ t, server: j.message?.serverTime, rows }) + "\n");
  } catch (e) {
    out.write(JSON.stringify({ t, err: String(e) }) + "\n");
  }
  if (Date.now() < end) setTimeout(tick, 5000 - (Date.now() - t));
}
tick();
