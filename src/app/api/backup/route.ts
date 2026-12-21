import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { chapters, libraryItems, manga, readerSettings } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ensureSeeded, recalculateLibraryUnread } from "@/lib/bootstrap";
import { isValidSourceId, READING_STATUSES, type ReadingStatus } from "@/lib/types";
import { pickFallbackCover } from "@/lib/sources/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const lib = await db
      .select({
        item: libraryItems,
        manga: manga,
      })
      .from(libraryItems)
      .innerJoin(manga, eq(libraryItems.mangaId, manga.id));

    const exportedLibrary = [];
    for (const row of lib) {
      const readCh = await db
        .select({ externalId: chapters.externalId })
        .from(chapters)
        .where(and(eq(chapters.mangaId, row.manga.id), eq(chapters.isRead, true)));

      exportedLibrary.push({
        sourceId: row.manga.sourceId,
        externalSlug: row.manga.externalSlug,
        sourceUrl: row.manga.sourceUrl,
        title: row.manga.title,
        coverUrl: row.manga.coverUrl,
        author: row.manga.author,
        status: row.manga.status,
        format: row.manga.format,
        genres: row.manga.genres,
        readingStatus: row.item.readingStatus,
        category: row.item.category,
        favorite: row.item.favorite,
        readChapters: readCh.map((c) => c.externalId),
      });
    }

    const [settings] = await db
      .select()
      .from(readerSettings)
      .where(eq(readerSettings.id, 1))
      .limit(1);

    const payload = {
      app: "KomaDesk",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: settings ?? null,
      library: exportedLibrary,
    };

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="komadesk-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (err) {
    console.error("GET /api/backup error:", err);
    return NextResponse.json({ error: "Failed to export backup" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = (await req.json()) as {
      library?: Array<{
        sourceId?: string;
        externalSlug?: string;
        sourceUrl?: string;
        title?: string;
        coverUrl?: string;
        author?: string;
        status?: string;
        format?: string;
        genres?: string[];
        readingStatus?: string;
        category?: string;
        favorite?: boolean;
        readChapters?: string[];
      }>;
    };

    if (!body || !Array.isArray(body.library)) {
      return NextResponse.json({ error: "Invalid KomaDesk backup JSON" }, { status: 400 });
    }

    let imported = 0;
    for (const entry of body.library) {
      if (!entry.sourceId || !isValidSourceId(entry.sourceId) || !entry.externalSlug || !entry.title) {
        continue;
      }

      const existing = (
        await db
          .select()
          .from(manga)
          .where(
            and(
              eq(manga.sourceId, entry.sourceId),
              eq(manga.externalSlug, entry.externalSlug)
            )
          )
          .limit(1)
      )[0];

      let mangaId = existing?.id;
      if (!mangaId) {
        const [ins] = await db
          .insert(manga)
          .values({
            sourceId: entry.sourceId,
            externalSlug: entry.externalSlug,
            sourceUrl: entry.sourceUrl || "",
            title: entry.title,
            coverUrl: entry.coverUrl || pickFallbackCover(entry.externalSlug),
            fallbackCover: pickFallbackCover(entry.externalSlug),
            author: entry.author || "Unknown",
            status: entry.status || "Ongoing",
            format: entry.format || "Manga",
            genres: Array.isArray(entry.genres) ? entry.genres : [],
          })
          .returning();
        mangaId = ins.id;
      }

      const validStatus: ReadingStatus = (READING_STATUSES as readonly string[]).includes(
        entry.readingStatus || ""
      )
        ? (entry.readingStatus as ReadingStatus)
        : "reading";

      await db
        .insert(libraryItems)
        .values({
          mangaId,
          readingStatus: validStatus,
          category: entry.category || "Default",
          favorite: Boolean(entry.favorite),
        })
        .onConflictDoUpdate({
          target: libraryItems.mangaId,
          set: {
            readingStatus: validStatus,
            category: entry.category || "Default",
            favorite: Boolean(entry.favorite),
          },
        });

      if (Array.isArray(entry.readChapters) && entry.readChapters.length > 0) {
        for (const extId of entry.readChapters) {
          await db
            .update(chapters)
            .set({ isRead: true, readAt: new Date() })
            .where(and(eq(chapters.mangaId, mangaId), eq(chapters.externalId, extId)));
        }
      }

      await recalculateLibraryUnread(mangaId);
      imported++;
    }

    return NextResponse.json({ imported });
  } catch (err) {
    console.error("POST /api/backup error:", err);
    return NextResponse.json({ error: "Failed to import backup" }, { status: 500 });
  }
}
