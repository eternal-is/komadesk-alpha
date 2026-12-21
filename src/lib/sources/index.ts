import { db } from "@/db";
import {
  chapters,
  libraryItems,
  manga,
  readingProgress,
  sources,
  type MangaRow,
  type SourceRow,
} from "@/db/schema";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { ensureSeeded, recalculateLibraryUnread } from "@/lib/bootstrap";
import { SHOWCASE_INK_PAGES } from "@/lib/seed-data";
import {
  SOURCE_IDS,
  type NormalizedChapter,
  type NormalizedMangaDetail,
  type NormalizedMangaSummary,
  type ReadingStatus,
  type SourceId,
} from "@/lib/types";
import {
  browseMangaKatana,
  getMangaKatanaDetail,
  getMangaKatanaPages,
  pingMangaKatana,
  searchMangaKatana,
} from "./mangakatana";
import {
  browseMangaGeko,
  getMangaGekoDetail,
  getMangaGekoPages,
  pingMangaGeko,
  searchMangaGeko,
} from "./mangageko";
import {
  browseMangaHub,
  getMangaHubDetail,
  getMangaHubPages,
  pingMangaHub,
  searchMangaHub,
} from "./mangahub";
import { pickFallbackCover } from "./utils";

// Lightweight in-memory TTL cache for browse feeds to make desktop navigation instantaneous
const feedCache = new Map<
  string,
  { expiresAt: number; payload: SourceBrowseResponse }
>();

export interface SourceBrowseResponse {
  items: NormalizedMangaSummary[];
  sourceStatus: Record<
    string,
    { live: boolean; latencyMs: number; count: number; mode: "live" | "cached"; note?: string }
  >;
}

export async function getAllSources(): Promise<SourceRow[]> {
  await ensureSeeded();
  return db.select().from(sources);
}

export async function getSourceById(sourceId: SourceId): Promise<SourceRow | null> {
  await ensureSeeded();
  const rows = await db.select().from(sources).where(eq(sources.id, sourceId)).limit(1);
  return rows[0] ?? null;
}

async function getLibraryStatusLookup(): Promise<
  Map<string, { readingStatus: ReadingStatus; unreadCount: number; mangaId: number }>
> {
  const rows = await db
    .select({
      sourceId: manga.sourceId,
      externalSlug: manga.externalSlug,
      mangaId: manga.id,
      readingStatus: libraryItems.readingStatus,
      unreadCount: libraryItems.unreadCount,
    })
    .from(libraryItems)
    .innerJoin(manga, eq(libraryItems.mangaId, manga.id));

  const map = new Map<
    string,
    { readingStatus: ReadingStatus; unreadCount: number; mangaId: number }
  >();
  for (const r of rows) {
    map.set(`${r.sourceId}:${r.externalSlug}`, {
      readingStatus: r.readingStatus as ReadingStatus,
      unreadCount: r.unreadCount,
      mangaId: r.mangaId,
    });
  }
  return map;
}

function attachLibraryFlags(
  items: NormalizedMangaSummary[],
  lookup: Map<string, { readingStatus: ReadingStatus; unreadCount: number; mangaId: number }>
): NormalizedMangaSummary[] {
  return items.map((item) => {
    const match = lookup.get(`${item.sourceId}:${item.externalSlug}`);
    if (!match) return { ...item, inLibrary: false, readingStatus: null };
    return {
      ...item,
      id: item.id ?? match.mangaId,
      inLibrary: true,
      readingStatus: match.readingStatus,
      unreadCount: match.unreadCount,
    };
  });
}

function rowToSummary(row: MangaRow): NormalizedMangaSummary {
  return {
    id: row.id,
    sourceId: row.sourceId as SourceId,
    externalSlug: row.externalSlug,
    sourceUrl: row.sourceUrl,
    title: row.title,
    coverUrl: row.coverUrl,
    fallbackCover: row.fallbackCover || pickFallbackCover(row.externalSlug),
    author: row.author,
    altTitles: row.altTitles,
    status: row.status,
    format: row.format,
    genres: Array.isArray(row.genres) ? row.genres : [],
    rating: row.rating,
    year: row.year,
    latestChapterText: row.latestChapterText,
    latestChapterNum: row.latestChapterNum,
    description: row.description,
    isLive: row.isLiveSynced,
  };
}

async function getCachedMangaForSource(
  sourceId: SourceId,
  query?: string,
  genre?: string
): Promise<NormalizedMangaSummary[]> {
  const conditions = [eq(manga.sourceId, sourceId)];
  if (query && query.trim().length > 0) {
    const pat = `%${query.trim()}%`;
    conditions.push(
      or(
        ilike(manga.title, pat),
        ilike(manga.altTitles, pat),
        ilike(manga.author, pat)
      )!
    );
  }
  const rows = await db
    .select()
    .from(manga)
    .where(and(...conditions))
    .orderBy(desc(manga.isShowcase), desc(manga.rating), desc(manga.updatedAt))
    .limit(40);

  let summaries = rows.map(rowToSummary);
  if (genre && genre !== "all") {
    const gl = genre.toLowerCase();
    summaries = summaries.filter((s) =>
      s.genres.some((g) => g.toLowerCase().includes(gl))
    );
  }
  return summaries;
}

export async function browseSources(params: {
  source: SourceId | "all";
  mode: "popular" | "latest";
  page?: number;
  genre?: string;
  query?: string;
  forceRefresh?: boolean;
}): Promise<SourceBrowseResponse> {
  await ensureSeeded();
  const page = Math.max(1, params.page ?? 1);
  const query = params.query?.trim() ?? "";
  const genre = params.genre?.trim() ?? "all";

  const cacheKey = `${params.source}|${params.mode}|${page}|${genre}|${query.toLowerCase()}`;
  const now = Date.now();
  const cached = !params.forceRefresh ? feedCache.get(cacheKey) : undefined;
  const lookup = await getLibraryStatusLookup();

  if (cached && cached.expiresAt > now) {
    return {
      items: attachLibraryFlags(cached.payload.items, lookup),
      sourceStatus: cached.payload.sourceStatus,
    };
  }

  const allSources = await db.select().from(sources);
  const targetIds: SourceId[] =
    params.source === "all" ? [...SOURCE_IDS] : [params.source];

  const activeSources = allSources.filter(
    (s) => targetIds.includes(s.id as SourceId) && (params.source !== "all" || s.enabled)
  );

  const sourceStatus: SourceBrowseResponse["sourceStatus"] = {};
  const buckets: NormalizedMangaSummary[][] = [];

  await Promise.all(
    activeSources.map(async (src) => {
      const sid = src.id as SourceId;
      let res: {
        items: NormalizedMangaSummary[];
        latencyMs: number;
        live: boolean;
        error?: string;
      } = { items: [], latencyMs: 0, live: false };

      try {
        if (query) {
          if (sid === "mangakatana") res = await searchMangaKatana(src, query, page);
          else if (sid === "mangageko") res = await searchMangaGeko(src, query);
          else res = await searchMangaHub(src, query, page);
        } else {
          if (sid === "mangakatana") res = await browseMangaKatana(src, params.mode, page, genre);
          else if (sid === "mangageko") res = await browseMangaGeko(src, params.mode, page, genre);
          else res = await browseMangaHub(src, params.mode, page, genre);
        }
      } catch (err) {
        res = {
          items: [],
          latencyMs: 0,
          live: false,
          error: err instanceof Error ? err.message : "Adapter error",
        };
      }

      if (res.live && res.items.length > 0) {
        sourceStatus[sid] = {
          live: true,
          latencyMs: res.latencyMs,
          count: res.items.length,
          mode: "live",
        };
        buckets.push(res.items);

        // Update lightweight status asynchronously
        db.update(sources)
          .set({
            status: "online",
            lastLatencyMs: res.latencyMs,
            lastCheckedAt: new Date(),
            statusNote: "Direct live scrape verified",
          })
          .where(eq(sources.id, sid))
          .catch(() => {});
      } else {
        // Fallback to indexed PostgreSQL cache for this source
        const fallback = await getCachedMangaForSource(sid, query, genre);
        sourceStatus[sid] = {
          live: false,
          latencyMs: res.latencyMs,
          count: fallback.length,
          mode: "cached",
          note: res.error || "Serving indexed catalog",
        };
        if (fallback.length > 0) {
          buckets.push(fallback);
        }
      }
    })
  );

  // Interleave results across sources when browsing 'all' so every source appears prominently above the fold
  const merged: NormalizedMangaSummary[] = [];
  if (params.source === "all" && buckets.length > 1) {
    const maxLen = Math.max(...buckets.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) {
      for (const b of buckets) {
        if (b[i]) merged.push(b[i]);
      }
    }
  } else {
    for (const b of buckets) merged.push(...b);
  }

  const payload: SourceBrowseResponse = { items: merged, sourceStatus };
  feedCache.set(cacheKey, {
    expiresAt: now + (query ? 60_000 : 120_000),
    payload,
  });

  return {
    items: attachLibraryFlags(merged, lookup),
    sourceStatus,
  };
}

/**
 * Upsert a manga + its chapters into PostgreSQL while preserving existing isRead & progress state!
 */
export async function persistMangaDetail(
  detail: NormalizedMangaDetail
): Promise<MangaRow> {
  const existing = (
    await db
      .select()
      .from(manga)
      .where(
        and(
          eq(manga.sourceId, detail.sourceId),
          eq(manga.externalSlug, detail.externalSlug)
        )
      )
      .limit(1)
  )[0];

  let mangaRow: MangaRow;
  if (existing) {
    const [updated] = await db
      .update(manga)
      .set({
        sourceUrl: detail.sourceUrl || existing.sourceUrl,
        title: detail.title || existing.title,
        altTitles: detail.altTitles || existing.altTitles,
        author:
          detail.author && detail.author !== "Unknown"
            ? detail.author
            : existing.author,
        artist: detail.artist || existing.artist,
        description: detail.description || existing.description,
        coverUrl: detail.coverUrl || existing.coverUrl,
        fallbackCover: detail.fallbackCover || existing.fallbackCover,
        status: detail.status || existing.status,
        format: detail.format || existing.format,
        genres: detail.genres.length > 0 ? detail.genres : existing.genres,
        rating: detail.rating || existing.rating,
        latestChapterText: detail.latestChapterText || existing.latestChapterText,
        latestChapterNum: Math.max(detail.latestChapterNum, existing.latestChapterNum),
        isLiveSynced: detail.liveFetchMode === "live" ? true : existing.isLiveSynced,
        cachedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(manga.id, existing.id))
      .returning();
    mangaRow = updated;
  } else {
    const [inserted] = await db
      .insert(manga)
      .values({
        sourceId: detail.sourceId,
        externalSlug: detail.externalSlug,
        sourceUrl: detail.sourceUrl,
        title: detail.title,
        altTitles: detail.altTitles || "",
        author: detail.author || "Unknown",
        artist: detail.artist || "",
        description: detail.description || "",
        coverUrl: detail.coverUrl,
        fallbackCover: detail.fallbackCover || pickFallbackCover(detail.externalSlug),
        status: detail.status || "Ongoing",
        format: detail.format || "Manga",
        genres: detail.genres || [],
        rating: detail.rating || 4.7,
        year: detail.year,
        latestChapterText: detail.latestChapterText || "",
        latestChapterNum: detail.latestChapterNum || 0,
        isLiveSynced: detail.liveFetchMode === "live",
        isShowcase: false,
        cachedAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    mangaRow = inserted;
  }

  // Upsert chapters without overwriting isRead / pagesCache
  if (detail.chapters.length > 0) {
    const batchSize = 100;
    for (let i = 0; i < detail.chapters.length; i += batchSize) {
      const slice = detail.chapters.slice(i, i + batchSize);
      await db
        .insert(chapters)
        .values(
          slice.map((ch) => ({
            mangaId: mangaRow.id,
            externalId: ch.externalId,
            sourceUrl: ch.sourceUrl,
            chapterNumber: ch.chapterNumber,
            chapterLabel: ch.chapterLabel,
            title: ch.title,
            scanlator: ch.scanlator,
            publishedText: ch.publishedText,
            pageCount: ch.pageCount || 0,
            isRead: false,
          }))
        )
        .onConflictDoNothing({
          target: [chapters.mangaId, chapters.externalId],
        });
    }
    await recalculateLibraryUnread(mangaRow.id);
  }

  return mangaRow;
}

export async function getUnifiedMangaDetail(
  sourceId: SourceId,
  slug: string,
  forceRefresh = false
): Promise<NormalizedMangaDetail | null> {
  await ensureSeeded();
  const src = await getSourceById(sourceId);
  if (!src) return null;

  const existing = (
    await db
      .select()
      .from(manga)
      .where(and(eq(manga.sourceId, sourceId), eq(manga.externalSlug, slug)))
      .limit(1)
  )[0];

  const isFresh =
    existing &&
    !forceRefresh &&
    (existing.isShowcase ||
      (existing.isLiveSynced &&
        Date.now() - existing.cachedAt.getTime() < 30 * 60 * 1000));

  let liveFetchMode: "live" | "cached" | "fallback" = "cached";
  let liveMessage: string | undefined;
  let mangaRow = existing;

  if (!isFresh) {
    let liveRes: { detail: NormalizedMangaDetail | null; latencyMs: number; error?: string } = {
      detail: null,
      latencyMs: 0,
    };

    try {
      if (sourceId === "mangakatana") liveRes = await getMangaKatanaDetail(src, slug);
      else if (sourceId === "mangageko") liveRes = await getMangaGekoDetail(src, slug);
      else liveRes = await getMangaHubDetail(src, slug);
    } catch (err) {
      liveRes = {
        detail: null,
        latencyMs: 0,
        error: err instanceof Error ? err.message : "Live fetch error",
      };
    }

    if (liveRes.detail) {
      mangaRow = await persistMangaDetail(liveRes.detail);
      liveFetchMode = "live";
    } else {
      liveMessage = liveRes.error;
      if (existing) {
        liveFetchMode = existing.isShowcase ? "cached" : "fallback";
      } else {
        // User navigated to an unknown slug (e.g., pasted a mangahub.io URL) — return null
        return null;
      }
    }
  } else {
    liveFetchMode = existing.isLiveSynced ? "live" : "cached";
    if (existing.isShowcase && sourceId === "mangahub") {
      liveMessage = "Offline-ready curated MangaHub archive with built-in ink pages";
    }
  }

  if (!mangaRow) return null;

  const chRows = await db
    .select()
    .from(chapters)
    .where(eq(chapters.mangaId, mangaRow.id))
    .orderBy(desc(chapters.chapterNumber), desc(chapters.id));

  const chIds = chRows.map((c) => c.id);
  const progressMap = new Map<
    number,
    { pageIndex: number; totalPages: number; completed: boolean }
  >();

  if (chIds.length > 0) {
    const progRows = await db
      .select()
      .from(readingProgress)
      .where(inArray(readingProgress.chapterId, chIds));
    for (const p of progRows) {
      progressMap.set(p.chapterId, {
        pageIndex: p.pageIndex,
        totalPages: p.totalPages,
        completed: p.completed,
      });
    }
  }

  const libRow = (
    await db
      .select()
      .from(libraryItems)
      .where(eq(libraryItems.mangaId, mangaRow.id))
      .limit(1)
  )[0];

  const normalizedChapters: NormalizedChapter[] = chRows.map((c) => {
    const prog = progressMap.get(c.id);
    return {
      id: c.id,
      externalId: c.externalId,
      sourceUrl: c.sourceUrl,
      chapterNumber: c.chapterNumber,
      chapterLabel: c.chapterLabel,
      title: c.title,
      scanlator: c.scanlator,
      publishedText: c.publishedText,
      pageCount: c.pageCount,
      isRead: c.isRead,
      pageIndex: prog?.pageIndex,
      totalPages: prog?.totalPages,
      completed: prog?.completed,
    };
  });

  return {
    id: mangaRow.id,
    sourceId: mangaRow.sourceId as SourceId,
    externalSlug: mangaRow.externalSlug,
    sourceUrl: mangaRow.sourceUrl,
    title: mangaRow.title,
    altTitles: mangaRow.altTitles,
    author: mangaRow.author,
    artist: mangaRow.artist,
    description: mangaRow.description,
    coverUrl: mangaRow.coverUrl,
    fallbackCover: mangaRow.fallbackCover || pickFallbackCover(mangaRow.externalSlug),
    status: mangaRow.status,
    format: mangaRow.format,
    genres: Array.isArray(mangaRow.genres) ? mangaRow.genres : [],
    rating: mangaRow.rating,
    year: mangaRow.year,
    latestChapterText: normalizedChapters[0]?.chapterLabel || mangaRow.latestChapterText,
    latestChapterNum: normalizedChapters[0]?.chapterNumber || mangaRow.latestChapterNum,
    chapters: normalizedChapters,
    isLive: liveFetchMode === "live",
    inLibrary: Boolean(libRow),
    readingStatus: (libRow?.readingStatus as ReadingStatus) ?? null,
    unreadCount: libRow?.unreadCount ?? 0,
    liveFetchMode,
    liveMessage,
  };
}

export async function getUnifiedChapterPages(
  sourceId: SourceId,
  slug: string,
  chapterExtId: string,
  forceRefresh = false
): Promise<{
  pages: string[];
  mode: "live" | "cached" | "fallback";
  chapter: NormalizedChapter | null;
  prevChapter: NormalizedChapter | null;
  nextChapter: NormalizedChapter | null;
  allChapters: NormalizedChapter[];
  manga: NormalizedMangaSummary | null;
  savedPageIndex: number;
  note?: string;
}> {
  await ensureSeeded();
  const detail = await getUnifiedMangaDetail(sourceId, slug, false);
  const src = await getSourceById(sourceId);

  if (!detail || !src) {
    return {
      pages: [],
      mode: "fallback",
      chapter: null,
      prevChapter: null,
      nextChapter: null,
      allChapters: [],
      manga: null,
      savedPageIndex: 0,
      note: "Series not found",
    };
  }

  // Chapters are sorted newest-first (desc). Next chapter is index - 1, prev is index + 1.
  const idx = detail.chapters.findIndex((c) => c.externalId === chapterExtId);
  const currentCh = idx >= 0 ? detail.chapters[idx] : null;
  const nextCh = idx > 0 ? detail.chapters[idx - 1] : null;
  const prevCh = idx >= 0 && idx < detail.chapters.length - 1 ? detail.chapters[idx + 1] : null;

  let chDbRow = currentCh?.id
    ? (await db.select().from(chapters).where(eq(chapters.id, currentCh.id)).limit(1))[0]
    : undefined;

  // If the chapter URL wasn't in our list yet, insert a placeholder row
  if (!chDbRow && detail.id) {
    const [inserted] = await db
      .insert(chapters)
      .values({
        mangaId: detail.id,
        externalId: chapterExtId,
        sourceUrl: `${src.baseUrl.replace(/\/$/, "")}/${chapterExtId}`,
        chapterNumber: 0,
        chapterLabel: chapterExtId,
        title: chapterExtId,
        scanlator: src.name,
      })
      .onConflictDoNothing()
      .returning();
    chDbRow = inserted;
  }

  const savedPageIndex = currentCh?.pageIndex ?? 0;

  // If MangaHub showcase or cached static /images/ pages exist, serve immediately
  if (
    !forceRefresh &&
    chDbRow?.pagesCache &&
    Array.isArray(chDbRow.pagesCache) &&
    chDbRow.pagesCache.length > 0 &&
    chDbRow.pagesCache[0].startsWith("/images/")
  ) {
    return {
      pages: chDbRow.pagesCache,
      mode: "cached",
      chapter: currentCh,
      prevChapter: prevCh,
      nextChapter: nextCh,
      allChapters: detail.chapters,
      manga: detail,
      savedPageIndex,
      note: "High-res built-in monochrome manga ink pages",
    };
  }

  // For MangaKatana, tokenized image URLs expire over time, so always fetch fresh tokens live!
  // For MangaGeko, fetch live chapter images (or use non-expiring cache if live fails).
  let livePages: string[] = [];
  let errorNote: string | undefined;

  try {
    if (sourceId === "mangakatana") {
      const res = await getMangaKatanaPages(src, slug, chapterExtId);
      livePages = res.pages;
      errorNote = res.error;
    } else if (sourceId === "mangageko") {
      const res = await getMangaGekoPages(src, chapterExtId);
      livePages = res.pages;
      errorNote = res.error;
    } else {
      const res = await getMangaHubPages(src, slug, chapterExtId);
      livePages = res.pages;
      errorNote = res.error;
    }
  } catch (err) {
    errorNote = err instanceof Error ? err.message : "Failed to fetch chapter images";
  }

  if (livePages.length > 0) {
    if (chDbRow) {
      await db
        .update(chapters)
        .set({
          pageCount: livePages.length,
          pagesCache: sourceId === "mangakatana" ? null : livePages,
        })
        .where(eq(chapters.id, chDbRow.id))
        .catch(() => {});
    }

    return {
      pages: livePages,
      mode: "live",
      chapter: currentCh ? { ...currentCh, pageCount: livePages.length } : null,
      prevChapter: prevCh,
      nextChapter: nextCh,
      allChapters: detail.chapters,
      manga: detail,
      savedPageIndex,
    };
  }

  // Fallback to cached URLs if available
  if (chDbRow?.pagesCache && chDbRow.pagesCache.length > 0) {
    return {
      pages: chDbRow.pagesCache,
      mode: "cached",
      chapter: currentCh,
      prevChapter: prevCh,
      nextChapter: nextCh,
      allChapters: detail.chapters,
      manga: detail,
      savedPageIndex,
      note: errorNote,
    };
  }

  // Final resilient fallback for demo/offline resilience on blocked sources
  return {
    pages: SHOWCASE_INK_PAGES.slice(0, 6),
    mode: "fallback",
    chapter: currentCh
      ? { ...currentCh, pageCount: 6 }
      : {
          externalId: chapterExtId,
          sourceUrl: detail.sourceUrl,
          chapterNumber: 1,
          chapterLabel: chapterExtId,
          title: chapterExtId,
          scanlator: src.name,
          publishedText: "",
          pageCount: 6,
        },
    prevChapter: prevCh,
    nextChapter: nextCh,
    allChapters: detail.chapters,
    manga: detail,
    savedPageIndex,
    note: errorNote || "Live source temporarily unavailable — showing fallback ink preview",
  };
}

export async function testAllSourcesHealth(): Promise<SourceRow[]> {
  await ensureSeeded();
  const rows = await db.select().from(sources);

  await Promise.all(
    rows.map(async (src) => {
      let result: {
        status: "online" | "cached" | "degraded" | "offline";
        latencyMs: number;
        note: string;
      };
      if (src.id === "mangakatana") result = await pingMangaKatana(src);
      else if (src.id === "mangageko") result = await pingMangaGeko(src);
      else result = await pingMangaHub(src);

      await db
        .update(sources)
        .set({
          status: result.status,
          lastLatencyMs: result.latencyMs,
          statusNote: result.note,
          lastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(sources.id, src.id));
    })
  );

  return db.select().from(sources);
}
