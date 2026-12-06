import { Client, Receiver } from "@upstash/qstash";
import { runJob, type ReminderJob } from "./reminders";

/**
 * Two ways of waking up at the right moment:
 *  - QStash (Upstash) for serverless hosting such as Vercel: a delayed HTTP call to /api/reminders/fire.
 *  - An in-process timer when running as a long-lived Node server (`next start`, Docker, dev).
 */
export type SchedulerKind = "qstash" | "memory";

export function schedulerKind(): SchedulerKind {
  return process.env.QSTASH_TOKEN ? "qstash" : "memory";
}

export function publicOrigin(fallback?: string): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return fallback ?? "http://localhost:3000";
}

export const FIRE_PATH = "/api/reminders/fire";
const label = (id: string) => `ttl-${id}`;

// ---------- in-memory ----------

const g = globalThis as unknown as { __ttlTimers?: Map<string, NodeJS.Timeout> };
const timers = (g.__ttlTimers ??= new Map());

function scheduleMemory(job: ReminderJob, atMs: number) {
  clearTimeout(timers.get(job.id));
  const delay = Math.max(0, atMs - Date.now());
  const timer = setTimeout(async () => {
    timers.delete(job.id);
    try {
      const next = await runJob(job);
      if (next) scheduleMemory(next.job, next.atMs);
    } catch (err) {
      console.error("Reminder failed", err);
    }
  }, delay);
  timers.set(job.id, timer);
}

// ---------- QStash ----------

let client: Client | null = null;
function qstash(): Client {
  return (client ??= new Client({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL }));
}

export async function scheduleJob(job: ReminderJob, atMs: number, origin?: string): Promise<void> {
  if (schedulerKind() === "memory") {
    scheduleMemory(job, atMs);
    return;
  }
  await qstash().publishJSON({
    url: `${publicOrigin(origin)}${FIRE_PATH}`,
    body: job,
    notBefore: Math.ceil(atMs / 1000),
    label: label(job.id),
    retries: 2,
  });
}

export async function cancelReminder(id: string): Promise<void> {
  if (schedulerKind() === "memory") {
    clearTimeout(timers.get(id));
    timers.delete(id);
    return;
  }
  await qstash().messages.cancel({ filter: { label: label(id) } });
}

export async function verifyQstash(signature: string | null, body: string, origin?: string): Promise<boolean> {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!signature || !currentSigningKey || !nextSigningKey) return false;
  try {
    const receiver = new Receiver({ currentSigningKey, nextSigningKey });
    return await receiver.verify({ signature, body, url: `${publicOrigin(origin)}${FIRE_PATH}` });
  } catch {
    return false;
  }
}
