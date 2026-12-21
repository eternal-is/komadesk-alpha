import { NextResponse } from "next/server";
import { db } from "@/db";
import { chapters, libraryItems, manga } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { ensureSeeded } from "@/lib/bootstrap";
import { getUnifiedMangaDetail } from "@/lib/sources";
import type { SourceId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await ensureSeeded();

    const items = await db
      .select({
        libId: libraryItems.id,
        mangaId: manga.id,
        sourceId: manga.sourceId,
        externalSlug: manga.externalSlug,
        title: manga.title,
        isShowcase: manga.isShowcase,
      })
      .from(libraryItems)
      .innerJoin(manga, eq(libraryItems.mangaId, manga.id));

    let checked = 0;
    let updatedSeries = 0;
    let newChaptersTotal = 0;
    const details: Array<{
      title: string;
      sourceId: string;
      newChapters: number;
      mode: string;
    }> = [];

    // Check up to 12 non-showcase items in parallel batches of 3 to be polite to live servers
    for (let i = 0; i < items.length; i += 3) {
      const batch = items.slice(i, i + 3);
      await Promise.all(
        batch.map(async (item) => {
          checked++;
          if (item.isShowcase) {
            await db
              .update(libraryItems)
              .set({ lastCheckedAt: new Date() })
              .where(eq(libraryItems.id, item.libId));
            details.push({
              title: item.title,
              sourceId: item.sourceId,
              newChapters: 0,
              mode: "cached",
            });
            return;
          }

          const beforeRes = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(chapters)
            .where(eq(chapters.mangaId, item.mangaId));
          const beforeCount = beforeRes[0]?.count ?? 0;

          const detail = await getUnifiedMangaDetail(
            item.sourceId as SourceId,
            item.externalSlug,
            true
          ).catch(() => null);

          const afterRes = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(chapters)
            .where(eq(chapters.mangaId, item.mangaId));
          const afterCount = afterRes[0]?.count ?? beforeCount;
          const added = Math.max(0, afterCount - beforeCount);

          await db
            .update(libraryItems)
            .set({ lastCheckedAt: new Date() })
            .where(eq(libraryItems.id, item.libId));

          if (added > 0) {
            updatedSeries++;
            newChaptersTotal += added;
          }

          details.push({
            title: item.title,
            sourceId: item.sourceId,
            newChapters: added,
            mode: detail?.liveFetchMode ?? "cached",
          });
        })
      );
    }

    return NextResponse.json({
      checked,
      updatedSeries,
      newChaptersTotal,
      details,
    });
  } catch (err) {
    console.error("POST /api/library/refresh error:", err);
    return NextResponse.json({ error: "Failed to check updates" }, { status: 500 });
  }
}
