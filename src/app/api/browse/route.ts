import { NextRequest, NextResponse } from "next/server";
import { browseSources } from "@/lib/sources";
import { isValidSourceId, type SourceId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const sourceParam = (sp.get("source") || "all").toLowerCase();
    // Friendly alias: accept "mangakakatana" too!
    const normalizedSource =
      sourceParam === "mangakakatana" ? "mangakatana" : sourceParam;

    const source: SourceId | "all" =
      normalizedSource === "all"
        ? "all"
        : isValidSourceId(normalizedSource)
          ? normalizedSource
          : "all";

    const modeParam = (sp.get("mode") || "popular").toLowerCase();
    const mode: "popular" | "latest" = modeParam === "latest" ? "latest" : "popular";

    const pageNum = Number.parseInt(sp.get("page") || "1", 10);
    const page = Number.isFinite(pageNum) && pageNum > 0 ? Math.min(pageNum, 50) : 1;

    const genre = sp.get("genre") || "all";
    const query = sp.get("q") || "";
    const forceRefresh = sp.get("refresh") === "1" || sp.get("refresh") === "true";

    const result = await browseSources({
      source,
      mode,
      page,
      genre,
      query,
      forceRefresh,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/browse error:", err);
    return NextResponse.json({ error: "Failed to browse sources" }, { status: 500 });
  }
}
