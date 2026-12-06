import { describe, expect, it } from "vitest";
import { parseMonitorResponse, parseStopIds } from "@/lib/server/monitor";

const sample = {
  data: {
    monitors: [
      {
        locationStop: { properties: { title: "Währinger Straße, Volksoper U", attributes: { rbl: 147 } } },
        lines: [
          {
            name: "40",
            towards: "Schottentor U",
            lineId: 140,
            trafficjam: false,
            departures: {
              departure: [
                { departureTime: { timePlanned: "2026-12-02T22:44:00.000+0100", timeReal: "2026-12-02T22:43:29.000+0100", countdown: 2 }, vehicle: { towards: "Schottentor U" } },
                { departureTime: { timePlanned: "2026-12-02T23:29:00.000+0100", countdown: 47 } },
              ],
            },
          },
        ],
      },
      {
        locationStop: { properties: { title: "Währinger Straße, Volksoper U", attributes: { rbl: 147 } } },
        lines: [{ name: "41", towards: "Schottentor U", lineId: 141, departures: { departure: [{ departureTime: { timePlanned: "2026-12-02T22:52:00.000+0100", timeReal: "2026-12-02T22:51:53.000+0100" } }] } }],
      },
    ],
    trafficInfos: [{ name: "x1", title: "Signalstörung", description: "U6 unterbrochen", relatedLines: ["U6"], relatedStops: [4601] }],
  },
  message: { value: "OK", messageCode: 1, serverTime: "2026-12-02T22:41:11.000+0100" },
};

describe("parseMonitorResponse", () => {
  const parsed = parseMonitorResponse(sample, 123);

  it("keeps every line at a shared stop separately", () => {
    expect(parsed.lines.map((l) => [l.stopId, l.lineId, l.name])).toEqual([
      [147, 140, "40"],
      [147, 141, "41"],
    ]);
  });

  it("marks timetable-only departures", () => {
    const deps = parsed.lines[0].departures;
    expect(deps[0]).toMatchObject({ realtime: true, time: "2026-12-02T22:43:29.000+0100", planned: "2026-12-02T22:44:00.000+0100" });
    expect(deps[1]).toMatchObject({ realtime: false, time: "2026-12-02T23:29:00.000+0100" });
  });

  it("parses disruptions and server time", () => {
    expect(parsed.disruptions[0]).toMatchObject({ title: "Signalstörung", lines: ["U6"], stopIds: [4601] });
    expect(parsed.serverTime).toBe("2026-12-02T22:41:11.000+0100");
  });
});

describe("parseStopIds", () => {
  it("validates input", () => {
    expect(parseStopIds("147,4205")).toEqual([147, 4205]);
    expect(parseStopIds("147,abc")).toBeNull();
    expect(parseStopIds("")).toBeNull();
    expect(parseStopIds(Array.from({ length: 31 }, (_, i) => i + 1).join(","))).toBeNull();
  });
});
