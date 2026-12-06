import { NextResponse } from "next/server";
import { getNetwork } from "@/lib/server/network";
import { compactNetwork } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getNetwork();
    return NextResponse.json(compactNetwork(data), {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Could not load the Wiener Linien network", details: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
