import { NextRequest, NextResponse } from "next/server";
import { getSuggestions } from "@/lib/suggest";
import { isValidSourceId, type SourceId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ source: string; slug: string }> }
) {
  try {
    const { source: rawSource, slug } = await context.params;
    const normalized = rawSource === "mangakakatana" ? "mangakatana" : rawSource;
    if (!isValidSourceId(normalized)) {
      return NextResponse.json({ error: "Invalid manga source" }, { status: 400 });
    }
    const sourceId: SourceId = normalized;
    const decodedSlug = decodeURIComponent(slug);

    const sp = req.nextUrl.searchParams;
    const limitParam = Number.parseInt(sp.get("limit") || "8", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 24) : 8;
    const refresh = sp.get("refresh") === "1";

    const payload = await getSuggestions(sourceId, decodedSlug, {
      limit,
      forceRefresh: refresh,
    });

    return NextResponse.json(payload);
  } catch (err) {
    console.error("GET suggested error:", err);
    return NextResponse.json({ error: "Failed to build suggestions" }, { status: 500 });
  }
}
