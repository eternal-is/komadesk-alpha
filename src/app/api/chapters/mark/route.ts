import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { chapters, manga } from "@/db/schema";
import { and, eq, inArray, lte } from "drizzle-orm";
import { ensureSeeded, recalculateLibraryUnread } from "@/lib/bootstrap";
import { chapterMarkSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = chapterMarkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid chapter mark payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const mangaRow = (
      await db
        .select({ id: manga.id })
        .from(manga)
        .where(and(eq(manga.sourceId, d.sourceId), eq(manga.externalSlug, d.externalSlug)))
        .limit(1)
    )[0];

    if (!mangaRow) {
      return NextResponse.json({ error: "Manga not found" }, { status: 404 });
    }

    const now = d.isRead ? new Date() : null;

    if (d.markAll) {
      await db
        .update(chapters)
        .set({ isRead: d.isRead, readAt: now })
        .where(eq(chapters.mangaId, mangaRow.id));
    } else if (d.upToChapterNumber !== undefined) {
      await db
        .update(chapters)
        .set({ isRead: d.isRead, readAt: now })
        .where(
          and(
            eq(chapters.mangaId, mangaRow.id),
            lte(chapters.chapterNumber, d.upToChapterNumber)
          )
        );
    } else if (d.chapterExternalIds && d.chapterExternalIds.length > 0) {
      await db
        .update(chapters)
        .set({ isRead: d.isRead, readAt: now })
        .where(
          and(
            eq(chapters.mangaId, mangaRow.id),
            inArray(chapters.externalId, d.chapterExternalIds)
          )
        );
    }

    await recalculateLibraryUnread(mangaRow.id);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/chapters/mark error:", err);
    return NextResponse.json({ error: "Failed to update chapters" }, { status: 500 });
  }
}
