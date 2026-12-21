import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { manga, readingHistory } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const limitParam = Number.parseInt(req.nextUrl.searchParams.get("limit") || "100", 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 250) : 100;

    const rows = await db
      .select({
        id: readingHistory.id,
        chapterId: readingHistory.chapterId,
        chapterExternalId: readingHistory.chapterExternalId,
        chapterLabel: readingHistory.chapterLabel,
        chapterTitle: readingHistory.chapterTitle,
        pageIndex: readingHistory.pageIndex,
        totalPages: readingHistory.totalPages,
        readAt: readingHistory.readAt,
        mangaId: manga.id,
        sourceId: manga.sourceId,
        externalSlug: manga.externalSlug,
        title: manga.title,
        coverUrl: manga.coverUrl,
        fallbackCover: manga.fallbackCover,
        format: manga.format,
      })
      .from(readingHistory)
      .innerJoin(manga, eq(readingHistory.mangaId, manga.id))
      .orderBy(desc(readingHistory.readAt))
      .limit(limit);

    return NextResponse.json({ items: rows });
  } catch (err) {
    console.error("GET /api/history error:", err);
    return NextResponse.json({ error: "Failed to load history" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureSeeded();
    const sp = req.nextUrl.searchParams;
    if (sp.get("clear") === "all") {
      await db.delete(readingHistory);
      return NextResponse.json({ cleared: true });
    }
    const idStr = sp.get("id");
    if (idStr) {
      const id = Number.parseInt(idStr, 10);
      if (!Number.isFinite(id)) {
        return NextResponse.json({ error: "Invalid history id" }, { status: 400 });
      }
      await db.delete(readingHistory).where(eq(readingHistory.id, id));
      return NextResponse.json({ deleted: true, id });
    }
    return NextResponse.json({ error: "Missing id or clear=all" }, { status: 400 });
  } catch (err) {
    console.error("DELETE /api/history error:", err);
    return NextResponse.json({ error: "Failed to delete history" }, { status: 500 });
  }
}
