import { describe, expect, it } from "vitest";
import { PredictionLearner, DEFAULT_RISK, quantile } from "@/lib/learning";
import type { LiveLine } from "@/lib/types";

const leg = { stopId: 4205, lineId: 302, lineName: "U2" };
const key = "4205:302";

function snapshot(planned: number, predicted: number, realtime = true): LiveLine[] {
  return [
    {
      stopId: 4205,
      lineId: 302,
      name: "U2",
      towards: "Karlsplatz",
      stopName: "Rathaus",
      trafficjam: false,
      departures: [{ time: new Date(predicted).toISOString(), planned: new Date(planned).toISOString(), realtime, towards: "Karlsplatz", barrierFree: true }],
    },
  ];
}

/** Simulate watching one train: forecast says `forecastOffset` from planned, it leaves `actualOffset` from planned. */
function watchTrain(l: PredictionLearner, start: number, actualOffsetSec: number, realtime = true) {
  const planned = start + 10 * 60_000;
  const actual = planned + actualOffsetSec * 1000;
  const requested = new Set([key]);
  // Poll every 20 s from 10 min before until it disappears.
  for (let t = start; t < actual; t += 20_000) {
    // The forecast converges on the truth in the last minute.
    const predicted = actual - t < 60_000 ? actual : planned;
    l.observe(snapshot(planned, predicted, realtime), requested, t);
  }
  l.observe([], requested, actual + 10_000);
}

describe("PredictionLearner", () => {
  it("uses defaults until it has seen enough departures", () => {
    const l = new PredictionLearner();
    expect(l.risk(leg, true, 360)).toEqual({ seconds: DEFAULT_RISK.metro.realtime, source: "default" });
    expect(l.risk(leg, false, 360)).toEqual({ seconds: DEFAULT_RISK.metro.scheduled, source: "default" });
  });

  it("learns that a line tends to leave early", () => {
    const l = new PredictionLearner();
    let t = Date.parse("2026-12-01T07:00:00Z");
    for (let i = 0; i < 12; i++) {
      watchTrain(l, t, -90); // always leaves 90 s ahead of the forecast
      t += 15 * 60_000;
    }
    const r = l.risk(leg, true, 360);
    expect(r.source).toBe("learned");
    expect(r.seconds).toBeGreaterThanOrEqual(90);
    expect(r.seconds).toBeLessThan(110);
  });

  it("does not add a margin for lines that run late", () => {
    const l = new PredictionLearner();
    let t = Date.parse("2026-12-01T07:00:00Z");
    for (let i = 0; i < 12; i++) {
      watchTrain(l, t, 60);
      t += 15 * 60_000;
    }
    expect(l.risk(leg, true, 360).seconds).toBe(5);
  });

  it("ignores vehicles that vanish while we were not watching", () => {
    const l = new PredictionLearner();
    const start = Date.parse("2026-12-01T07:00:00Z");
    const planned = start + 10 * 60_000;
    l.observe(snapshot(planned, planned), new Set([key]), start);
    l.observe([], new Set([key]), planned + 5 * 60_000); // app was closed in between
    expect(l.samples).toHaveLength(0);
  });

  it("computes quantiles", () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([0, 10], 0.1)).toBe(1);
  });
});

describe("suggestWalkMinutes", async () => {
  const { suggestWalkMinutes } = await import("@/lib/learning");
  it("needs at least three walks", () => {
    expect(suggestWalkMinutes([200, 210], 5)).toBeNull();
  });
  it("suggests a shorter walk when you are faster than planned", () => {
    expect(suggestWalkMinutes([250, 260, 270, 255], 6)).toBe(4.5);
  });
  it("leans towards slower walks (70th percentile)", () => {
    expect(suggestWalkMinutes([180, 185, 190, 300], 2)).toBe(3.5);
  });
  it("ignores tiny differences", () => {
    expect(suggestWalkMinutes([290, 300, 310], 5)).toBeNull();
  });
});

describe("ground truth", () => {
  it("weights platform confirmations and catches early departures the feed never shows", () => {
    const l = new PredictionLearner();
    const t0 = Date.parse("2026-12-01T07:00:00Z");
    // Three times the user saw the U2 leave 60 s before what was forecast 4–6 min earlier.
    for (let i = 0; i < 3; i++) {
      const forecast = t0 + i * 3_600_000 + 10 * 60_000;
      l.addGroundTruth(key, "U2", { 4: { p: forecast, r: 1 }, 5: { p: forecast, r: 1 }, 6: { p: forecast, r: 1 } }, forecast - 60_000, forecast);
    }
    const r = l.risk(leg, true, 300);
    expect(r.source).toBe("learned");
    expect(r.seconds).toBeGreaterThanOrEqual(60);
    expect(l.stats(key).confirmed).toBe(3);
  });
});

describe("ground truth sanity", () => {
  it("ignores confirmations that are clearly about another vehicle", () => {
    const l = new PredictionLearner();
    const f = Date.parse("2026-12-01T07:10:00Z");
    expect(l.addGroundTruth(key, "U2", { 5: { p: f, r: 1 } }, f - 6 * 60_000, f)).toBe(0);
  });
});

describe("forgiving input", () => {
  it("ignores a walk where the tap was forgotten until much later", async () => {
    const { suggestWalkMinutes, plausibleWalks } = await import("@/lib/learning");
    expect(plausibleWalks([250, 260, 270, 255, 1500])).toEqual([250, 260, 270, 255]);
    expect(suggestWalkMinutes([250, 260, 270, 255, 1500], 6)).toBe(4.5);
    // A tap right at the door doesn't drag it down either.
    expect(suggestWalkMinutes([250, 260, 270, 255, 40], 6)).toBe(4.5);
  });
  it("can still correct a badly configured walking time", async () => {
    const { suggestWalkMinutes } = await import("@/lib/learning");
    expect(suggestWalkMinutes([480, 490, 500], 2)).toBe(8);
  });
  it("takes back an accidental confirmation", () => {
    const l = new PredictionLearner();
    const f = Date.parse("2026-12-01T07:10:00Z");
    const tapped = f - 120_000;
    expect(l.addGroundTruth(key, "U2", { 3: { p: f, r: 1 }, 5: { p: f, r: 1 } }, tapped, tapped)).toBe(2);
    expect(l.removeGroundTruth(key, tapped)).toBe(2);
    expect(l.stats(key).confirmed).toBe(0);
  });
});
