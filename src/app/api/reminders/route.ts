import { NextResponse, type NextRequest } from "next/server";
import { isPushEndpoint, pushConfigured } from "@/lib/server/push";
import { initialSchedule, MAX_HORIZON_MS, watchSchedule, type ReminderJob } from "@/lib/server/reminders";
import { cancelReminder, scheduleJob } from "@/lib/server/scheduler";

export const dynamic = "force-dynamic";

const clamp = (n: unknown, min: number, max: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
};

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export async function POST(req: NextRequest) {
  if (!pushConfigured()) return NextResponse.json({ error: "Push is not configured on this server" }, { status: 501 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const sub = body.subscription as ReminderJob["subscription"] | undefined;
  const planned = String(body.planned ?? "");
  const plannedMs = Date.parse(planned);
  if (
    !ID_RE.test(String(body.id ?? "")) ||
    !sub ||
    !isPushEndpoint(sub.endpoint) ||
    !sub.keys?.p256dh ||
    !sub.keys?.auth ||
    !Number.isFinite(plannedMs) ||
    plannedMs - Date.now() > MAX_HORIZON_MS ||
    plannedMs < Date.now() - 10 * 60_000
  ) {
    return NextResponse.json({ error: "Invalid reminder" }, { status: 400 });
  }

  const job: Omit<ReminderJob, "stage" | "hops"> = {
    id: String(body.id),
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    stopId: clamp(body.stopId, 1, 1e7),
    lineId: clamp(body.lineId, 1, 1e7),
    lineName: String(body.lineName ?? "").slice(0, 16),
    towards: String(body.towards ?? "").slice(0, 80),
    planned,
    walkSeconds: clamp(body.walkSeconds, 0, 3600),
    bufferSeconds: clamp(body.bufferSeconds, 0, 900),
    headsUpSeconds: clamp(body.headsUpSeconds, 0, 1800),
    riskRealtimeSeconds: clamp(body.riskRealtimeSeconds, 0, 300),
    riskScheduledSeconds: clamp(body.riskScheduledSeconds, 0, 300),
  };

  try {
    let first: ReminderJob, atMs: number;
    if (body.left === true) {
      // Replaces the pending "leave" notification for this reminder with the walking watch.
      await cancelReminder(job.id);
      ({ job: first, atMs } = await watchSchedule(job));
    } else {
      ({ job: first, atMs } = await initialSchedule(job));
    }
    await scheduleJob(first, atMs, req.nextUrl.origin);
    return NextResponse.json({ ok: true, firstAt: atMs });
  } catch (err) {
    console.error("Failed to schedule reminder", err);
    return NextResponse.json({ error: "Could not schedule reminder" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!ID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  try {
    await cancelReminder(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Failed to cancel reminder", err);
    return NextResponse.json({ error: "Could not cancel reminder" }, { status: 502 });
  }
}
