import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { libraryItems, readerSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getUnifiedChapterPages } from "@/lib/sources";
import {
  DEFAULT_READER_SETTINGS,
  isValidSourceId,
  toProxiedImageUrl,
  type SourceId,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: {
    params: Promise<{ source: string; slug: string; chapterId: string }>;
  }
) {
  try {
    const { source: rawSource, slug, chapterId } = await context.params;
    const normalized = rawSource === "mangakakatana" ? "mangakatana" : rawSource;
    if (!isValidSourceId(normalized)) {
      return NextResponse.json({ error: "Invalid manga source" }, { status: 400 });
    }
    const sourceId: SourceId = normalized;
    const decodedSlug = decodeURIComponent(slug);
    const decodedChapterId = decodeURIComponent(chapterId);
    const refresh = req.nextUrl.searchParams.get("refresh") === "1";

    const data = await getUnifiedChapterPages(
      sourceId,
      decodedSlug,
      decodedChapterId,
      refresh
    );

    if (!data.manga) {
      return NextResponse.json({ error: "Series or chapter not found" }, { status: 404 });
    }

    const [settingsRow] = await db
      .select()
      .from(readerSettings)
      .where(eq(readerSettings.id, 1))
      .limit(1);

    const libRow = data.manga.id
      ? (
          await db
            .select()
            .from(libraryItems)
            .where(eq(libraryItems.mangaId, data.manga.id))
            .limit(1)
        )[0]
      : undefined;

    const proxiedPages = data.pages.map((url, idx) => ({
      index: idx,
      rawUrl: url,
      url: toProxiedImageUrl(url, sourceId),
    }));

    return NextResponse.json({
      ...data,
      pages: proxiedPages,
      settings: settingsRow ?? DEFAULT_READER_SETTINGS,
      seriesOverrides: libRow
        ? {
            libraryItemId: libRow.id,
            preferredMode: libRow.preferredMode,
            preferredDirection: libRow.preferredDirection,
            preferredFit: libRow.preferredFit,
          }
        : null,
    });
  } catch (err) {
    console.error("GET chapter pages error:", err);
    return NextResponse.json({ error: "Failed to load chapter pages" }, { status: 500 });
  }
}
