import { NextResponse, type NextRequest } from "next/server";
import { runJob, type ReminderJob } from "@/lib/server/reminders";
import { scheduleJob, schedulerKind, verifyQstash } from "@/lib/server/scheduler";

export const dynamic = "force-dynamic";

/** Called by QStash at the scheduled time. Not used with the in-memory scheduler. */
export async function POST(req: NextRequest) {
  if (schedulerKind() !== "qstash") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const raw = await req.text();
  const ok = await verifyQstash(req.headers.get("upstash-signature"), raw, req.nextUrl.origin);
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  const job = JSON.parse(raw) as ReminderJob;
  const next = await runJob(job);
  if (next) await scheduleJob(next.job, next.atMs, req.nextUrl.origin);
  return NextResponse.json({ ok: true, next: next?.atMs ?? null });
}
