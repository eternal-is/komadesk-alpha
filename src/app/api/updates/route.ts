import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { chapters, libraryItems, manga } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const limitParam = Number.parseInt(req.nextUrl.searchParams.get("limit") || "60", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 150) : 60;
    const unreadOnly = req.nextUrl.searchParams.get("unread") === "1";

    const rows = await db
      .select({
        chapterId: chapters.id,
        chapterExternalId: chapters.externalId,
        chapterNumber: chapters.chapterNumber,
        chapterLabel: chapters.chapterLabel,
        chapterTitle: chapters.title,
        scanlator: chapters.scanlator,
        publishedText: chapters.publishedText,
        publishedAt: chapters.publishedAt,
        isRead: chapters.isRead,
        mangaId: manga.id,
        sourceId: manga.sourceId,
        externalSlug: manga.externalSlug,
        title: manga.title,
        coverUrl: manga.coverUrl,
        fallbackCover: manga.fallbackCover,
        readingStatus: libraryItems.readingStatus,
      })
      .from(chapters)
      .innerJoin(manga, eq(chapters.mangaId, manga.id))
      .innerJoin(libraryItems, eq(libraryItems.mangaId, manga.id))
      .orderBy(desc(chapters.publishedAt), desc(chapters.chapterNumber))
      .limit(limit * 2);

    const filtered = unreadOnly ? rows.filter((r) => !r.isRead) : rows;
    return NextResponse.json({ items: filtered.slice(0, limit) });
  } catch (err) {
    console.error("GET /api/updates error:", err);
    return NextResponse.json({ error: "Failed to load updates" }, { status: 500 });
  }
}
