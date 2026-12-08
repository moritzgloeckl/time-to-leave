import { describe, expect, it } from "vitest";
import { buildOption, formatCountdown, tripOptions, urgencyFor, walkAutoFinish, platformDepartureMs, BRISK_WALK_FACTOR, MIN_PLATFORM_SECONDS, PLATFORM_GIVE_UP_MS, WALK_GIVE_UP_MS } from "@/lib/timing";
import type { Leg, LiveLine } from "@/lib/types";

const NOW = Date.parse("2026-12-02T08:00:00+01:00");
const at = (min: number, sec = 0) => new Date(NOW + min * 60_000 + sec * 1000).toISOString();

const u2: Leg = { stopId: 4205, lineId: 302, lineName: "U2", stationName: "Rathaus", towards: "Karlsplatz", walkMinutes: 5 };
const tram: Leg = { stopId: 147, lineId: 141, lineName: "41", stationName: "Volksoper", towards: "Schottentor", walkMinutes: 2 };

function line(leg: Leg, minutes: number[], realtime = true): LiveLine {
  return {
    stopId: leg.stopId,
    lineId: leg.lineId,
    name: leg.lineName,
    towards: leg.towards,
    stopName: leg.stationName,
    trafficjam: false,
    departures: minutes.map((m) => ({ time: at(m), planned: at(m), realtime, towards: leg.towards, barrierFree: true })),
  };
}

describe("buildOption", () => {
  it("leaves walk + buffer + risk before departure", () => {
    const o = buildOption(u2, 0, line(u2, [10]).departures[0], NOW, 60, { seconds: 30, source: "learned" });
    // 10 min - 5 min walk - 60 s buffer - 30 s risk = 3:30
    expect(o.secondsUntilLeave).toBe(210);
    expect(o.urgency).toBe("relaxed");
    expect(o.waitIfLeftNow).toBe(300);
  });

  it("is 'go' once it's time and 'hurry' when it gets tight", () => {
    const dep = line(u2, [6]).departures[0];
    expect(buildOption(u2, 0, dep, NOW, 60).urgency).toBe("go"); // 60 s left on platform if leaving now
    expect(buildOption(u2, 0, dep, NOW + 40_000, 60).urgency).toBe("hurry"); // 20 s left
  });
});

describe("tripOptions", () => {
  it("drops departures you can't reach even at a brisk walk, keeps tight ones as 'hurry'", () => {
    const live = new Map([["4205:302", line(u2, [3, 5, 9, 14])]]);
    const opts = tripOptions([u2], live, NOW, 60);
    // 5 min walk, brisk ≈ 3:00: the bus in 3 min is out of reach, the one in 5 min is catchable if you hurry.
    expect(opts.map((o) => o.departureMs)).toEqual([at(5), at(9), at(14)].map(Date.parse));
    expect(opts[0].urgency).toBe("hurry");
    expect(opts.every((o) => NOW <= o.departureMs - BRISK_WALK_FACTOR * 5 * 60_000 - MIN_PLATFORM_SECONDS * 1000)).toBe(true);
  });

  it("does not hide a bus you can make when the walking time is set too long", () => {
    // Walking time set to 5 min, really 3 min; bus in 3:30 min.
    const leg = { ...u2, walkMinutes: 5 };
    const dep = { time: new Date(NOW + 210_000).toISOString(), planned: "x", realtime: true, towards: "Hietzing U", barrierFree: true };
    const live = new Map([["4205:302", { ...line(u2, []), departures: [dep] }]]);
    const opts = tripOptions([leg], live, NOW, 60);
    expect(opts).toHaveLength(1);
    expect(opts[0].urgency).toBe("hurry");
  });

  it("merges several legs and orders by when you have to leave", () => {
    const live = new Map([
      ["4205:302", line(u2, [12])],
      ["147:141", line(tram, [6, 20])],
    ]);
    const opts = tripOptions([u2, tram], live, NOW, 60);
    expect(opts.map((o) => o.leg.lineName)).toEqual(["41", "U2", "41"]);
  });

  it("only uses the line that was configured at a shared stop", () => {
    const forty = { ...line(tram, [1]), lineId: 140, name: "40" };
    const live = new Map([
      ["147:140", forty],
      ["147:141", line(tram, [8])],
    ]);
    const opts = tripOptions([tram], live, NOW, 60);
    expect(opts).toHaveLength(1);
    expect(opts[0].leg.lineName).toBe("41");
  });
});

describe("helpers", () => {
  it("formats countdowns", () => {
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(3725)).toBe("1:02:05");
    expect(formatCountdown(-3)).toBe("0:00");
  });
  it("maps urgency", () => {
    expect(urgencyFor(400, 999)).toBe("relaxed");
    expect(urgencyFor(120, 999)).toBe("soon");
    expect(urgencyFor(30, 999)).toBe("ready");
    expect(urgencyFor(-5, 60)).toBe("go");
    expect(urgencyFor(-50, 10)).toBe("hurry");
  });
});

describe("lineGroups", () => {
  it("groups platforms of the same line and direction, in insertion order", async () => {
    const { lineGroups } = await import("@/lib/timing");
    const base = { lineName: "U6", stationName: "Längenfeldgasse", walkMinutes: 5 };
    const groups = lineGroups([
      { ...base, stopId: 1, lineId: 6, towards: "Siebenhirten" },
      { ...base, stopId: 2, lineId: 4, lineName: "U4", towards: "Hütteldorf" },
      { ...base, stopId: 3, lineId: 6, towards: "Siebenhirten" },
    ]);
    expect(groups.map((g) => [g.key, g.legs.length])).toEqual([["6|Siebenhirten", 2], ["4|Hütteldorf", 1]]);
  });
});

import { applyBundle, bundleSuggestions, cleanDestination, lineGroups as groupsOf, removeBundle } from "@/lib/timing";

describe("same-destination bundles", () => {
  const at = (lineName: string, lineId: number, towards: string, stationName = "Schwedenplatz") => ({
    stopId: lineId * 10,
    lineId,
    lineName,
    stationName,
    towards,
    walkMinutes: 2,
  });
  const buses = [at("12A", 412, "Westbahnhof"), at("13A", 413, "Westbahnhof S U"), at("14A", 414, "Westbahnhof S U"), at("10A", 410, "Bhf. Meidling S U, Eichenstraße")];

  it("cleans destination names", () => {
    expect(cleanDestination("Hietzing U")).toBe("Hietzing");
    expect(cleanDestination("Bhf. Meidling S U, Eichenstraße")).toBe("Meidling");
    expect(cleanDestination("Bhf. Atzgersdorf S (üb. Rosenhügelstr.)")).toBe("Atzgersdorf");
    expect(cleanDestination("Siebenhirten")).toBe("Siebenhirten");
  });

  it("suggests only lines at the same stop to the same place", () => {
    const s = bundleSuggestions(buses);
    expect(s).toHaveLength(1);
    expect(s[0].label).toBe("Westbahnhof");
    expect(s[0].legs.map((l) => l.lineName)).toEqual(["12A", "13A", "14A"]);
  });

  it("suggests nothing for different lines and stations", () => {
    const mixed = [at("U3", 303, "Simmering", "Westbahnhof"), at("U6", 306, "Siebenhirten", "Längenfeldgasse"), at("U4", 304, "Hütteldorf", "Schwedenplatz")];
    expect(bundleSuggestions(mixed)).toEqual([]);
  });

  it("merges into one group and splits again", () => {
    const merged = applyBundle(buses, bundleSuggestions(buses)[0].legs, "Westbahnhof");
    const groups = groupsOf(merged);
    expect(groups.map((g) => g.legs.map((l) => l.lineName).join("+"))).toEqual(["12A+13A+14A", "10A"]);
    expect(groups[0].bundle).toBe("Westbahnhof");
    expect(bundleSuggestions(merged)).toEqual([]);
    const split = removeBundle(merged, "Westbahnhof");
    expect(groupsOf(split)).toHaveLength(4);
    expect(split.some((l) => "bundle" in l)).toBe(false);
  });

  it("suggests adding a newly added line to an existing bundle", () => {
    const merged = applyBundle(buses, buses.slice(0, 3), "Westbahnhof");
    const withNew = [...merged, at("15A", 415, "Westbahnhof")];
    const s = bundleSuggestions(withNew);
    expect(s).toHaveLength(1);
    expect(s[0].legs.map((l) => l.lineName)).toEqual(["12A", "13A", "14A", "15A"]);
  });
});

describe("walkAutoFinish", () => {
  const dep = NOW + 60_000;
  it("ends a walk when the departure drops out of the feed before arrival", () => {
    expect(walkAutoFinish({ departureMs: dep }, true, NOW)).toBe(true);
    expect(walkAutoFinish({ departureMs: dep }, false, dep + WALK_GIVE_UP_MS + 1)).toBe(true);
    expect(walkAutoFinish({ departureMs: dep }, false, dep)).toBe(false);
  });
  it("keeps waiting on the platform even when the feed says it has left", () => {
    const s = { departureMs: dep, arrivedAt: NOW };
    expect(walkAutoFinish(s, true, dep + 60_000)).toBe(false);
    expect(walkAutoFinish(s, true, dep + 5 * 60_000)).toBe(false);
    expect(walkAutoFinish(s, true, dep + PLATFORM_GIVE_UP_MS + 1)).toBe(true);
  });
});

describe("platformDepartureMs", () => {
  const forecast = NOW + 5 * 60_000;
  const arrived = NOW;
  it("uses the tap when it is close to the forecast", () => {
    expect(platformDepartureMs(forecast, arrived, forecast + 60_000)).toBe(forecast + 60_000);
    expect(platformDepartureMs(forecast, arrived, forecast - 90_000)).toBe(forecast - 90_000);
  });
  it("falls back to the forecast for a forgotten or very late tap", () => {
    expect(platformDepartureMs(forecast, arrived)).toBe(forecast);
    expect(platformDepartureMs(forecast, arrived, forecast + 60 * 60_000)).toBe(forecast);
  });
  it("never reports a negative wait", () => {
    expect(platformDepartureMs(forecast, forecast + 30_000)).toBe(forecast + 30_000);
  });
});
