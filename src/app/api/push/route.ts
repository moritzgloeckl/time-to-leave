import { NextResponse } from "next/server";
import { vapidPublicKey } from "@/lib/server/push";
import { schedulerKind } from "@/lib/server/scheduler";

export const dynamic = "force-dynamic";

export async function GET() {
  const publicKey = vapidPublicKey();
  return NextResponse.json(
    { enabled: Boolean(publicKey), publicKey, scheduler: schedulerKind() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
