import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeparturesResponse } from "@/lib/types";

let departureTime = "";
let realtime = true;
vi.mock("@/lib/server/monitor", () => ({
  getDepartures: async (): Promise<DeparturesResponse> => ({
    serverTime: null,
    fetchedAt: 0,
    disruptions: [],
    lines: departureTime
      ? [{ stopId: 4205, lineId: 302, name: "U2", towards: "Karlsplatz", stopName: "Rathaus", trafficjam: false, departures: [{ time: departureTime, planned: PLANNED, realtime, towards: "Karlsplatz", barrierFree: true }] }]
      : [],
  }),
}));
vi.mock("@/lib/server/push", () => ({ sendPush: vi.fn(async () => "sent") }));

const { processJob, watchSchedule } = await import("@/lib/server/reminders");

const NOW = Date.parse("2026-12-02T08:00:00Z");
const PLANNED = new Date(NOW + 15 * 60_000).toISOString();
const base = {
  id: "abcdefgh12",
  subscription: { endpoint: "https://push.example/x", keys: { p256dh: "a", auth: "b" } },
  stopId: 4205,
  lineId: 302,
  lineName: "U2",
  towards: "Karlsplatz",
  planned: PLANNED,
  walkSeconds: 300,
  bufferSeconds: 60,
  headsUpSeconds: 120,
  riskRealtimeSeconds: 30,
  riskScheduledSeconds: 90,
  hops: 0,
};

beforeEach(() => {
  departureTime = PLANNED;
  realtime = true;
});

describe("processJob", () => {
  it("re-schedules a heads-up when the vehicle is late", async () => {
    departureTime = new Date(NOW + 17 * 60_000).toISOString(); // 2 min late
    const out = await processJob({ ...base, stage: "headsup" }, NOW + 7 * 60_000 + 30_000);
    expect(out.kind).toBe("reschedule");
    // leave = 17 min − 5 walk − 1 buffer − 0.5 risk = 10:30, heads-up 2 min earlier = 8:30
    if (out.kind === "reschedule") expect(out.atMs).toBe(NOW + 8 * 60_000 + 30_000);
    expect(out.sent).toBeUndefined();
  });

  it("sends 'leave now' and starts watching while you walk", async () => {
    const out = await processJob({ ...base, stage: "leave" }, NOW + 8 * 60_000 + 30_000);
    expect(out.sent?.title).toBe("Jetzt losgehen");
    expect(out.kind).toBe("reschedule");
    if (out.kind === "reschedule") expect(out.job.stage).toBe("watch");
  });

  it("uses the bigger margin for timetable-only departures", async () => {
    realtime = false;
    // leave = 15 − 5 − 1 − 1.5 = 7:30
    const out = await processJob({ ...base, stage: "leave" }, NOW + 7 * 60_000);
    expect(out.kind).toBe("reschedule");
    if (out.kind === "reschedule") expect(out.atMs).toBe(NOW + 7 * 60_000 + 30_000);
  });

  it("warns while walking if the train is suddenly early", async () => {
    departureTime = new Date(NOW + 14 * 60_000).toISOString();
    const out = await processJob({ ...base, stage: "watch", baselineMs: Date.parse(PLANNED) }, NOW + 10 * 60_000);
    expect(out.sent?.title).toMatch(/Beeil dich/);
  });

  it("tells you when the vehicle disappears early (cancelled)", async () => {
    departureTime = "";
    const out = await processJob({ ...base, stage: "headsup" }, NOW + 5 * 60_000);
    expect(out.kind).toBe("done");
    expect(out.sent?.title).toMatch(/nicht mehr angezeigt/);
  });
});

describe("watchSchedule", () => {
  it("skips 'leave now' once you have left and only watches for an earlier departure", async () => {
    const { hops: _hops, ...job } = base;
    const { job: watch, atMs } = await watchSchedule(job, NOW);
    expect(watch.stage).toBe("watch");
    expect(watch.baselineMs).toBe(Date.parse(PLANNED));
    expect(atMs).toBe(NOW + 60_000);

    const quiet = await processJob(watch, NOW + 60_000);
    expect(quiet.sent).toBeUndefined();

    departureTime = new Date(Date.parse(PLANNED) - 60_000).toISOString();
    const warned = await processJob(watch, NOW + 60_000);
    expect(warned.sent?.title).toMatch(/^Beeil dich/);
  });
});
