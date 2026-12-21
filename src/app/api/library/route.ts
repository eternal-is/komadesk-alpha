import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { chapters, libraryItems, manga, readingProgress } from "@/db/schema";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { ensureSeeded, recalculateLibraryUnread } from "@/lib/bootstrap";
import { getUnifiedMangaDetail } from "@/lib/sources";
import { pickFallbackCover } from "@/lib/sources/utils";
import { isValidSourceId, libraryMutateSchema, SOURCE_META } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureSeeded();
    const sp = req.nextUrl.searchParams;
    const statusFilter = sp.get("status") || "all";
    const sourceFilter = sp.get("source") || "all";
    const categoryFilter = sp.get("category") || "all";
    const sortParam = sp.get("sort") || "last_read";
    const query = (sp.get("q") || "").trim().toLowerCase();

    const rows = await db
      .select({
        libraryItem: libraryItems,
        manga: manga,
      })
      .from(libraryItems)
      .innerJoin(manga, eq(libraryItems.mangaId, manga.id))
      .orderBy(desc(libraryItems.lastReadAt), desc(libraryItems.addedAt));

    const mangaIds = rows.map((r) => r.manga.id);
    const latestProgressByManga = new Map<
      number,
      {
        chapterExternalId: string;
        chapterLabel: string;
        chapterTitle: string;
        pageIndex: number;
        totalPages: number;
        updatedAt: Date;
      }
    >();

    if (mangaIds.length > 0) {
      const progRows = await db
        .select({
          mangaId: readingProgress.mangaId,
          pageIndex: readingProgress.pageIndex,
          totalPages: readingProgress.totalPages,
          updatedAt: readingProgress.updatedAt,
          chapterExternalId: chapters.externalId,
          chapterLabel: chapters.chapterLabel,
          chapterTitle: chapters.title,
        })
        .from(readingProgress)
        .innerJoin(chapters, eq(readingProgress.chapterId, chapters.id))
        .where(inArray(readingProgress.mangaId, mangaIds))
        .orderBy(desc(readingProgress.updatedAt));

      for (const p of progRows) {
        if (!latestProgressByManga.has(p.mangaId)) {
          latestProgressByManga.set(p.mangaId, {
            chapterExternalId: p.chapterExternalId,
            chapterLabel: p.chapterLabel,
            chapterTitle: p.chapterTitle,
            pageIndex: p.pageIndex,
            totalPages: p.totalPages,
            updatedAt: p.updatedAt,
          });
        }
      }
    }

    // Aggregate status counts & distinct categories before applying tab filters
    const statusCounts: Record<string, number> = {
      all: rows.length,
      reading: 0,
      plan_to_read: 0,
      completed: 0,
      on_hold: 0,
      dropped: 0,
    };
    const categorySet = new Set<string>();
    let totalUnread = 0;

    for (const r of rows) {
      statusCounts[r.libraryItem.readingStatus] =
        (statusCounts[r.libraryItem.readingStatus] ?? 0) + 1;
      if (r.libraryItem.category) categorySet.add(r.libraryItem.category);
      totalUnread += r.libraryItem.unreadCount;
    }

    let items = rows.map((r) => ({
      id: r.libraryItem.id,
      mangaId: r.manga.id,
      readingStatus: r.libraryItem.readingStatus,
      category: r.libraryItem.category,
      favorite: r.libraryItem.favorite,
      unreadCount: r.libraryItem.unreadCount,
      totalChapters: r.libraryItem.totalChapters,
      preferredMode: r.libraryItem.preferredMode,
      preferredDirection: r.libraryItem.preferredDirection,
      preferredFit: r.libraryItem.preferredFit,
      addedAt: r.libraryItem.addedAt,
      lastReadAt: r.libraryItem.lastReadAt,
      lastCheckedAt: r.libraryItem.lastCheckedAt,
      manga: {
        id: r.manga.id,
        sourceId: r.manga.sourceId,
        externalSlug: r.manga.externalSlug,
        sourceUrl: r.manga.sourceUrl,
        title: r.manga.title,
        author: r.manga.author,
        coverUrl: r.manga.coverUrl,
        fallbackCover: r.manga.fallbackCover,
        status: r.manga.status,
        format: r.manga.format,
        genres: Array.isArray(r.manga.genres) ? r.manga.genres : [],
        rating: r.manga.rating,
        latestChapterText: r.manga.latestChapterText,
        latestChapterNum: r.manga.latestChapterNum,
      },
      lastProgress: latestProgressByManga.get(r.manga.id) ?? null,
    }));

    if (statusFilter !== "all") {
      items = items.filter((i) => i.readingStatus === statusFilter);
    }
    if (sourceFilter !== "all" && isValidSourceId(sourceFilter)) {
      items = items.filter((i) => i.manga.sourceId === sourceFilter);
    }
    if (categoryFilter !== "all") {
      items = items.filter((i) => i.category === categoryFilter);
    }
    if (query) {
      items = items.filter(
        (i) =>
          i.manga.title.toLowerCase().includes(query) ||
          i.manga.author.toLowerCase().includes(query) ||
          i.category.toLowerCase().includes(query)
      );
    }

    items.sort((a, b) => {
      if (sortParam === "title") {
        return a.manga.title.localeCompare(b.manga.title);
      }
      if (sortParam === "unread") {
        return b.unreadCount - a.unreadCount;
      }
      if (sortParam === "added") {
        return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
      }
      // default: last_read (favorites bump null-read)
      const ta = a.lastReadAt ? new Date(a.lastReadAt).getTime() : 0;
      const tb = b.lastReadAt ? new Date(b.lastReadAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
    });

    // Keep unused imports clean via void references if none
    void asc;
    void sql;

    return NextResponse.json({
      items,
      statusCounts,
      categories: Array.from(categorySet).sort(),
      totalUnread,
    });
  } catch (err) {
    console.error("GET /api/library error:", err);
    return NextResponse.json({ error: "Failed to load library" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = libraryMutateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid library item payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    let mangaRow = (
      await db
        .select()
        .from(manga)
        .where(
          and(
            eq(manga.sourceId, data.sourceId),
            eq(manga.externalSlug, data.externalSlug)
          )
        )
        .limit(1)
    )[0];

    if (!mangaRow) {
      // Try inserting quick stub metadata if caller passed title/cover so bookmarking from Browse is instant
      if (data.title) {
        const [inserted] = await db
          .insert(manga)
          .values({
            sourceId: data.sourceId,
            externalSlug: data.externalSlug,
            sourceUrl:
              data.sourceUrl ||
              `${SOURCE_META[data.sourceId].baseUrl}/manga/${data.externalSlug}`,
            title: data.title,
            author: data.author || "Unknown",
            coverUrl: data.coverUrl || pickFallbackCover(data.externalSlug),
            fallbackCover: pickFallbackCover(data.externalSlug),
            status: data.status || "Ongoing",
            format: data.format || "Manga",
            genres: data.genres || [],
            latestChapterText: data.latestChapterText || "",
            latestChapterNum: data.latestChapterNum || 0,
            isLiveSynced: false,
            isShowcase: false,
          })
          .onConflictDoNothing()
          .returning();
        mangaRow = inserted;
      }

      if (!mangaRow) {
        await getUnifiedMangaDetail(data.sourceId, data.externalSlug, false);
        mangaRow = (
          await db
            .select()
            .from(manga)
            .where(
              and(
                eq(manga.sourceId, data.sourceId),
                eq(manga.externalSlug, data.externalSlug)
              )
            )
            .limit(1)
        )[0];
      }
    }

    if (!mangaRow) {
      return NextResponse.json(
        { error: "Could not locate manga to add to library" },
        { status: 404 }
      );
    }

    const existingLib = (
      await db
        .select()
        .from(libraryItems)
        .where(eq(libraryItems.mangaId, mangaRow.id))
        .limit(1)
    )[0];

    let libRow;
    if (existingLib) {
      const [updated] = await db
        .update(libraryItems)
        .set({
          readingStatus: data.readingStatus ?? existingLib.readingStatus,
          category: data.category ?? existingLib.category,
          favorite: data.favorite ?? existingLib.favorite,
        })
        .where(eq(libraryItems.id, existingLib.id))
        .returning();
      libRow = updated;
    } else {
      const [inserted] = await db
        .insert(libraryItems)
        .values({
          mangaId: mangaRow.id,
          readingStatus: data.readingStatus,
          category: data.category,
          favorite: Boolean(data.favorite),
          addedAt: new Date(),
          lastCheckedAt: new Date(),
        })
        .returning();
      libRow = inserted;
    }

    await recalculateLibraryUnread(mangaRow.id);

    const [freshLib] = await db
      .select()
      .from(libraryItems)
      .where(eq(libraryItems.id, libRow.id))
      .limit(1);

    return NextResponse.json({ item: freshLib, manga: mangaRow }, { status: existingLib ? 200 : 201 });
  } catch (err) {
    console.error("POST /api/library error:", err);
    return NextResponse.json({ error: "Failed to save to library" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureSeeded();
    const sp = req.nextUrl.searchParams;
    const mangaIdStr = sp.get("mangaId");
    const source = sp.get("source");
    const slug = sp.get("slug");

    if (mangaIdStr) {
      const id = Number.parseInt(mangaIdStr, 10);
      if (!Number.isFinite(id)) {
        return NextResponse.json({ error: "Invalid mangaId" }, { status: 400 });
      }
      await db.delete(libraryItems).where(eq(libraryItems.mangaId, id));
      return NextResponse.json({ deleted: true });
    }

    if (source && slug && isValidSourceId(source)) {
      const m = (
        await db
          .select({ id: manga.id })
          .from(manga)
          .where(and(eq(manga.sourceId, source), eq(manga.externalSlug, slug)))
          .limit(1)
      )[0];
      if (m) {
        await db.delete(libraryItems).where(eq(libraryItems.mangaId, m.id));
      }
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json(
      { error: "Provide mangaId or source & slug" },
      { status: 400 }
    );
  } catch (err) {
    console.error("DELETE /api/library error:", err);
    return NextResponse.json({ error: "Failed to remove from library" }, { status: 500 });
  }
}
