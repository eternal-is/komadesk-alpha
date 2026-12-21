import { NextRequest, NextResponse } from "next/server";
import { browseSources, getUnifiedMangaDetail } from "@/lib/sources";
import { isValidSourceId, SOURCE_IDS, type SourceId } from "@/lib/types";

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
    const refresh = req.nextUrl.searchParams.get("refresh") === "1";
    const wantAlternatives = req.nextUrl.searchParams.get("alternatives") === "1";

    const detail = await getUnifiedMangaDetail(sourceId, decodedSlug, refresh);
    if (!detail) {
      return NextResponse.json(
        { error: "Manga not found or could not be fetched from source" },
        { status: 404 }
      );
    }

    if (wantAlternatives) {
      const otherSources = SOURCE_IDS.filter((s) => s !== sourceId);
      const searchTitle = detail.title.split(":")[0].trim().slice(0, 50);
      const altResults = await Promise.all(
        otherSources.map((s) =>
          browseSources({ source: s, mode: "popular", query: searchTitle })
            .then((r) => r.items.slice(0, 4))
            .catch(() => [])
        )
      );
      return NextResponse.json({
        detail,
        alternatives: altResults.flat(),
      });
    }

    return NextResponse.json({ detail });
  } catch (err) {
    console.error("GET /api/manga/[source]/[slug] error:", err);
    return NextResponse.json({ error: "Failed to load manga details" }, { status: 500 });
  }
}
