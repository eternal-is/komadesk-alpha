import { NextRequest, NextResponse } from "next/server";
import { FEATURED_RANGES, getFeatured, type FeaturedRange } from "@/lib/featured";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawRange = (sp.get("range") || "today").toLowerCase();
    const range: FeaturedRange = (FEATURED_RANGES as readonly string[]).includes(rawRange)
      ? (rawRange as FeaturedRange)
      : "today";

    const refresh = sp.get("refresh") === "1" || sp.get("refresh") === "true";
    const sourceFilter = (sp.get("source") || "all").toLowerCase();

    const payload = await getFeatured(range, {
      forceRefresh: refresh,
      sourceFilter: sourceFilter === "mangakakatana" ? "mangakatana" : sourceFilter,
    });

    return NextResponse.json(payload);
  } catch (err) {
    console.error("GET /api/featured error:", err);
    return NextResponse.json({ error: "Failed to build featured board" }, { status: 500 });
  }
}
