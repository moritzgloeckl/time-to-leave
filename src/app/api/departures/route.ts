import { NextResponse, type NextRequest } from "next/server";
import { getDepartures, parseStopIds } from "@/lib/server/monitor";

export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
};

export async function GET(req: NextRequest) {
  const stopIds = parseStopIds(req.nextUrl.searchParams.get("stops"));
  if (!stopIds) {
    return NextResponse.json({ error: "Pass ?stops=1,2,3 (max 30 numeric stop ids)" }, { status: 400, headers: NO_STORE });
  }
  try {
    const data = await getDepartures(stopIds);
    return NextResponse.json({ ...data, ageMs: Date.now() - data.fetchedAt }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { error: "Wiener Linien nicht erreichbar", details: err instanceof Error ? err.message : String(err) },
      { status: 502, headers: NO_STORE },
    );
  }
}
