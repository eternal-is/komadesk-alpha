import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  chapters,
  libraryItems,
  manga,
  readingHistory,
  readingProgress,
} from "@/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
import { ensureSeeded, recalculateLibraryUnread } from "@/lib/bootstrap";
import { progressSaveSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const limitParam = Number.parseInt(req.nextUrl.searchParams.get("limit") || "12", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 30) : 12;

    const rows = await db
      .select({
        progressId: readingProgress.id,
        pageIndex: readingProgress.pageIndex,
        totalPages: readingProgress.totalPages,
        scrollRatio: readingProgress.scrollRatio,
        completed: readingProgress.completed,
        updatedAt: readingProgress.updatedAt,
        chapterId: chapters.id,
        chapterExternalId: chapters.externalId,
        chapterNumber: chapters.chapterNumber,
        chapterLabel: chapters.chapterLabel,
        chapterTitle: chapters.title,
        mangaId: manga.id,
        sourceId: manga.sourceId,
        externalSlug: manga.externalSlug,
        title: manga.title,
        coverUrl: manga.coverUrl,
        fallbackCover: manga.fallbackCover,
        format: manga.format,
        latestChapterText: manga.latestChapterText,
        latestChapterNum: manga.latestChapterNum,
      })
      .from(readingProgress)
      .innerJoin(chapters, eq(readingProgress.chapterId, chapters.id))
      .innerJoin(manga, eq(readingProgress.mangaId, manga.id))
      .orderBy(desc(readingProgress.updatedAt))
      .limit(limit * 3);

    // Deduplicate to the single most recently read chapter per manga
    const seen = new Set<number>();
    const items = [];
    for (const r of rows) {
      if (seen.has(r.mangaId)) continue;
      seen.add(r.mangaId);
      items.push(r);
      if (items.length >= limit) break;
    }

    return NextResponse.json({ items });
  } catch (err) {
    console.error("GET /api/progress error:", err);
    return NextResponse.json({ error: "Failed to load reading progress" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = progressSaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid progress payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const mangaRow = (
      await db
        .select()
        .from(manga)
        .where(and(eq(manga.sourceId, d.sourceId), eq(manga.externalSlug, d.externalSlug)))
        .limit(1)
    )[0];

    if (!mangaRow) {
      return NextResponse.json({ error: "Manga not found" }, { status: 404 });
    }

    const chapterRow = (
      await db
        .select()
        .from(chapters)
        .where(
          and(
            eq(chapters.mangaId, mangaRow.id),
            eq(chapters.externalId, d.chapterExternalId)
          )
        )
        .limit(1)
    )[0];

    if (!chapterRow) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const safePage = Math.min(d.pageIndex, Math.max(0, d.totalPages - 1));
    const isCompleted =
      d.completed ??
      (d.totalPages > 1
        ? safePage >= d.totalPages - 1 || d.scrollRatio >= 0.92
        : safePage === 0);

    const now = new Date();

    const [savedProgress] = await db
      .insert(readingProgress)
      .values({
        mangaId: mangaRow.id,
        chapterId: chapterRow.id,
        pageIndex: safePage,
        totalPages: d.totalPages,
        scrollRatio: d.scrollRatio,
        completed: isCompleted,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: readingProgress.chapterId,
        set: {
          pageIndex: safePage,
          totalPages: d.totalPages,
          scrollRatio: d.scrollRatio,
          completed: isCompleted,
          updatedAt: now,
        },
      })
      .returning();

    if (isCompleted && !chapterRow.isRead) {
      await db
        .update(chapters)
        .set({ isRead: true, readAt: now, pageCount: d.totalPages })
        .where(eq(chapters.id, chapterRow.id));
    } else if (chapterRow.pageCount === 0 && d.totalPages > 0) {
      await db
        .update(chapters)
        .set({ pageCount: d.totalPages })
        .where(eq(chapters.id, chapterRow.id));
    }

    // Update library item lastReadAt & unread count if in library
    await db
      .update(libraryItems)
      .set({ lastReadAt: now })
      .where(eq(libraryItems.mangaId, mangaRow.id));

    await recalculateLibraryUnread(mangaRow.id);

    // Coalesce recent reading_history entries for the same chapter within 15 minutes
    const recentCutoff = new Date(now.getTime() - 15 * 60 * 1000);
    const recentEntry = (
      await db
        .select()
        .from(readingHistory)
        .where(
          and(
            eq(readingHistory.chapterId, chapterRow.id),
            gt(readingHistory.readAt, recentCutoff)
          )
        )
        .orderBy(desc(readingHistory.readAt))
        .limit(1)
    )[0];

    if (recentEntry) {
      await db
        .update(readingHistory)
        .set({
          pageIndex: safePage,
          totalPages: d.totalPages,
          readAt: now,
        })
        .where(eq(readingHistory.id, recentEntry.id));
    } else {
      await db.insert(readingHistory).values({
        mangaId: mangaRow.id,
        chapterId: chapterRow.id,
        chapterExternalId: chapterRow.externalId,
        chapterLabel: d.chapterLabel || chapterRow.chapterLabel,
        chapterTitle: d.chapterTitle || chapterRow.title,
        pageIndex: safePage,
        totalPages: d.totalPages,
        readAt: now,
      });
    }

    return NextResponse.json({ progress: savedProgress, completed: isCompleted });
  } catch (err) {
    console.error("POST /api/progress error:", err);
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
