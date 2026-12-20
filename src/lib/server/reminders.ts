import type { PushSubscription } from "web-push";
import { getDepartures } from "./monitor";
import { sendPush, type PushMessage } from "./push";
import { formatClock, formatRelative, MIN_PLATFORM_SECONDS } from "../timing";

/**
 * headsup – "leave in 2 min"
 * leave   – "leave now"
 * watch   – while you walk: warn if the vehicle suddenly runs earlier
 */
export type ReminderStage = "headsup" | "leave" | "watch";

export interface ReminderJob {
  id: string;
  subscription: PushSubscription;
  stopId: number;
  lineId: number;
  lineName: string;
  towards: string;
  /** Scheduled departure time (ISO) – identifies the vehicle across refreshes. */
  planned: string;
  walkSeconds: number;
  bufferSeconds: number;
  headsUpSeconds: number;
  /** Extra safety margin if the departure has real-time data (learned on the device). */
  riskRealtimeSeconds: number;
  /** Extra safety margin if the departure is timetable-only. */
  riskScheduledSeconds: number;
  stage: ReminderStage;
  /** Departure time the user was told about when they left (watch stage). */
  baselineMs?: number;
  /** Safety counter against endless re-scheduling. */
  hops: number;
}

/** Fire this close to the target or later → send now instead of re-scheduling. */
const FIRE_WINDOW_MS = 20_000;
const MAX_HOPS = 20;
const WATCH_INTERVAL_MS = 60_000;
/** Warn while walking if the vehicle got at least this much earlier. */
const WATCH_THRESHOLD_MS = 40_000;
export const MAX_HORIZON_MS = 3 * 60 * 60 * 1000;

export type JobOutcome =
  | { kind: "done"; sent?: PushMessage }
  | { kind: "reschedule"; job: ReminderJob; atMs: number; sent?: PushMessage };

export interface StageTimes {
  departureMs: number;
  leaveAtMs: number;
  latestLeaveMs: number;
  headsUpAtMs: number;
  /** When the user arrives at the platform if they left on time. */
  arriveMs: number;
}

export function stageTimes(
  job: Pick<ReminderJob, "walkSeconds" | "bufferSeconds" | "headsUpSeconds">,
  departureMs: number,
  riskSeconds: number,
): StageTimes {
  const leaveAtMs = departureMs - (job.walkSeconds + job.bufferSeconds + riskSeconds) * 1000;
  return {
    departureMs,
    leaveAtMs,
    latestLeaveMs: departureMs - (job.walkSeconds + MIN_PLATFORM_SECONDS) * 1000,
    headsUpAtMs: leaveAtMs - job.headsUpSeconds * 1000,
    arriveMs: leaveAtMs + job.walkSeconds * 1000,
  };
}

async function lookupDeparture(job: ReminderJob): Promise<{ ms: number; realtime: boolean } | null> {
  const data = await getDepartures([job.stopId]);
  const line = data.lines.find((l) => l.stopId === job.stopId && l.lineId === job.lineId);
  const dep = line?.departures.find((d) => d.planned === job.planned);
  return dep ? { ms: Date.parse(dep.time), realtime: dep.realtime } : null;
}

const label = (job: ReminderJob) => `${job.lineName} → ${job.towards}`;
const tag = (job: ReminderJob) => `ttl-${job.id}`;

/**
 * Run one step of a reminder: look up the latest real-time data and either send
 * the notification for the current stage or push it back if the vehicle moved.
 */
export async function processJob(job: ReminderJob, nowMs = Date.now()): Promise<JobOutcome> {
  let dep: { ms: number; realtime: boolean } | null;
  try {
    dep = await lookupDeparture(job);
  } catch {
    // Upstream hiccup: retry shortly instead of letting the reminder die silently.
    if (job.hops >= MAX_HOPS) return { kind: "done" };
    return { kind: "reschedule", job: { ...job, hops: job.hops + 1 }, atMs: nowMs + 15_000 };
  }

  const plannedMs = Date.parse(job.planned);
  if (!dep) {
    if (job.stage !== "watch" && nowMs < plannedMs - 60_000) {
      return {
        kind: "done",
        sent: {
          title: `${job.lineName} um ${formatClock(plannedMs)} wird nicht mehr angezeigt`,
          body: "Sie fällt vielleicht aus. Öffne die App für die nächste Abfahrt.",
          tag: tag(job),
          urgent: true,
        },
      };
    }
    return { kind: "done" };
  }

  const risk = dep.realtime ? job.riskRealtimeSeconds : job.riskScheduledSeconds;
  const times = stageTimes(job, dep.ms, risk);

  if (job.stage === "headsup") {
    const leaveIn = times.leaveAtMs - nowMs;
    if (leaveIn <= 30_000) return processJob({ ...job, stage: "leave" }, nowMs);
    if (times.headsUpAtMs - nowMs > FIRE_WINDOW_MS && job.hops < MAX_HOPS) {
      return { kind: "reschedule", job: { ...job, hops: job.hops + 1 }, atMs: times.headsUpAtMs };
    }
    return {
      kind: "reschedule",
      job: { ...job, stage: "leave" },
      atMs: times.leaveAtMs,
      sent: {
        title: `Los in ${formatRelative(leaveIn / 1000)}`,
        body: `${label(job)} fährt um ${formatClock(dep.ms)}. Mach dich fertig.`,
        tag: tag(job),
      },
    };
  }

  if (job.stage === "leave") {
    if (times.leaveAtMs - nowMs > FIRE_WINDOW_MS && job.hops < MAX_HOPS) {
      return { kind: "reschedule", job: { ...job, hops: job.hops + 1 }, atMs: times.leaveAtMs };
    }
    if (nowMs > times.latestLeaveMs) {
      return {
        kind: "done",
        sent: {
          title: `Die ${job.lineName} erreichst du wohl nicht mehr`,
          body: `Sie fährt um ${formatClock(dep.ms)}. Öffne die App für die nächste.`,
          tag: tag(job),
        },
      };
    }
    const sent: PushMessage = {
      title: "Jetzt losgehen",
      body: `${label(job)} fährt um ${formatClock(dep.ms)} – in ${formatRelative((dep.ms - nowMs) / 1000)}.`,
      tag: tag(job),
      urgent: true,
    };
    const arriveMs = nowMs + job.walkSeconds * 1000;
    if (arriveMs - nowMs > WATCH_INTERVAL_MS) {
      return {
        kind: "reschedule",
        job: { ...job, stage: "watch", baselineMs: dep.ms, hops: 0 },
        atMs: nowMs + WATCH_INTERVAL_MS,
        sent,
      };
    }
    return { kind: "done", sent };
  }

  // stage === "watch": the user is walking. Warn if the vehicle got noticeably earlier.
  const baseline = job.baselineMs ?? dep.ms;
  let sent: PushMessage | undefined;
  let nextBaseline = baseline;
  if (baseline - dep.ms >= WATCH_THRESHOLD_MS) {
    sent = {
      title: `Beeil dich – ${job.lineName} ist ${formatRelative((baseline - dep.ms) / 1000)} früher`,
      body: `Fährt jetzt um ${formatClock(dep.ms)} (in ${formatRelative((dep.ms - nowMs) / 1000)}).`,
      tag: tag(job),
      urgent: true,
    };
    nextBaseline = dep.ms;
  }
  // Keep watching until shortly before departure.
  const next = nowMs + WATCH_INTERVAL_MS;
  if (next < dep.ms - 60_000 && job.hops < MAX_HOPS) {
    return { kind: "reschedule", job: { ...job, baselineMs: nextBaseline, hops: job.hops + 1 }, atMs: next, sent };
  }
  return { kind: "done", sent };
}

/** Process a job and deliver its notification. Returns where to schedule next, if anywhere. */
export async function runJob(job: ReminderJob): Promise<{ job: ReminderJob; atMs: number } | null> {
  const outcome = await processJob(job);
  if (outcome.sent) {
    const result = await sendPush(job.subscription, outcome.sent);
    if (result === "gone") return null;
  }
  if (outcome.kind === "reschedule") return { job: outcome.job, atMs: outcome.atMs };
  return null;
}

/** The user already left: only watch for the vehicle getting earlier while they walk. */
export async function watchSchedule(job: Omit<ReminderJob, "stage" | "hops">, nowMs = Date.now()): Promise<{ job: ReminderJob; atMs: number }> {
  const base: ReminderJob = { ...job, stage: "watch", hops: 0 };
  const dep = await lookupDeparture(base).catch(() => null);
  return { job: { ...base, baselineMs: dep?.ms ?? Date.parse(job.planned) }, atMs: nowMs + WATCH_INTERVAL_MS };
}

/** First stage + time for a new reminder. */
export async function initialSchedule(job: Omit<ReminderJob, "stage" | "hops">): Promise<{ job: ReminderJob; atMs: number }> {
  const base: ReminderJob = { ...job, stage: job.headsUpSeconds > 0 ? "headsup" : "leave", hops: 0 };
  const dep = await lookupDeparture(base);
  const plannedMs = Date.parse(job.planned);
  const ms = dep?.ms ?? plannedMs;
  const risk = dep?.realtime === false ? job.riskScheduledSeconds : job.riskRealtimeSeconds;
  const times = stageTimes(base, ms, risk);
  const atMs = base.stage === "headsup" ? times.headsUpAtMs : times.leaveAtMs;
  return { job: base, atMs: Math.max(Date.now(), atMs) };
}
