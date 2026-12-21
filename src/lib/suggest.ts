import { db } from "@/db";
import { libraryItems, manga, suggestions } from "@/db/schema";
import { eq, ne, or, ilike } from "drizzle-orm";
import { ensureSeeded } from "./bootstrap";
import { browseSources } from "./sources";
import { pickFallbackCover } from "./sources/utils";
import {
  SOURCE_META,
  isValidSourceId,
  type NormalizedMangaSummary,
  type ReadingStatus,
  type SourceId,
} from "./types";

export interface SuggestedEntry {
  score: number;
  reason: string;
  matchedGenres: string[];
  manga: NormalizedMangaSummary;
}

const SUGGESTION_TTL_MS = 60 * 60 * 1000;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "his", "her", "she", "him",
  "into", "over", "under", "after", "before", "when", "while", "their", "they",
  "manga", "manhwa", "manhua", "chapter", "series", "story", "comic",
]);

function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    const w = raw.trim();
    if (w.length > 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w)) out.add(w);
  }
  return out;
}

function rowToSummary(row: typeof manga.$inferSelect): NormalizedMangaSummary {
  return {
    id: row.id,
    sourceId: row.sourceId as SourceId,
    externalSlug: row.externalSlug,
    sourceUrl: row.sourceUrl,
    title: row.title,
    coverUrl: row.coverUrl,
    fallbackCover: row.fallbackCover || pickFallbackCover(row.externalSlug),
    author: row.author,
    status: row.status,
    format: row.format,
    genres: Array.isArray(row.genres) ? row.genres : [],
    rating: row.rating,
    latestChapterText: row.latestChapterText,
    latestChapterNum: row.latestChapterNum,
    description: row.description,
    isLive: row.isLiveSynced,
  };
}

/**
 * Build the reader's taste profile from the Library they actually saved.
 * Favourites and active reads weigh heavier than dropped titles.
 */
async function tasteProfile(): Promise<{
  genres: Map<string, number>;
  formats: Map<string, number>;
  hasLibrary: boolean;
  topGenre: string | null;
}> {
  const weight: Record<ReadingStatus, number> = {
    reading: 1.5,
    plan_to_read: 0.8,
    completed: 1.2,
    on_hold: 0.4,
    dropped: 0.25,
  };

  const rows = await db
    .select({
      readingStatus: libraryItems.readingStatus,
      favorite: libraryItems.favorite,
      genres: manga.genres,
      format: manga.format,
    })
    .from(libraryItems)
    .innerJoin(manga, eq(libraryItems.mangaId, manga.id));

  const genres = new Map<string, number>();
  const formats = new Map<string, number>();

  for (const r of rows) {
    const w =
      (weight[(r.readingStatus as ReadingStatus) ?? "reading"] ?? 1) * (r.favorite ? 1.6 : 1);
    const list = Array.isArray(r.genres) ? r.genres : [];
    for (const g of list) {
      const key = g.trim().toLowerCase();
      if (key) genres.set(key, (genres.get(key) ?? 0) + w);
    }
    if (r.format) formats.set(r.format, (formats.get(r.format) ?? 0) + w);
  }

  let topGenre: string | null = null;
  let best = 0;
  for (const [g, w] of genres) {
    if (w > best) {
      best = w;
      topGenre = g;
    }
  }

  return { genres, formats, hasLibrary: rows.length > 0, topGenre };
}

/** Titles the reader already saved — never suggest what is already on the shelf. */
async function savedKeys(): Promise<Set<string>> {
  const rows = await db
    .select({ sourceId: manga.sourceId, externalSlug: manga.externalSlug })
    .from(libraryItems)
    .innerJoin(manga, eq(libraryItems.mangaId, manga.id));
  return new Set(rows.map((r) => `${r.sourceId}:${r.externalSlug}`));
}

async function loadPool(
  sourceId: SourceId,
  slug: string
): Promise<Map<string, NormalizedMangaSummary>> {
  const pool = new Map<string, NormalizedMangaSummary>();
  const saved = await savedKeys();

  // 1) Everything already cached in PostgreSQL (grows as the reader browses)
  const cachedRows = await db
    .select()
    .from(manga)
    .where(
      or(
        ne(manga.externalSlug, slug),
        ne(manga.sourceId, sourceId)
      )!
    )
    .limit(400);

  for (const row of cachedRows) {
    if (row.sourceId === sourceId && row.externalSlug === slug) continue;
    if (saved.has(`${row.sourceId}:${row.externalSlug}`)) continue;
    const s = rowToSummary(row);
    pool.set(`${s.sourceId}:${s.externalSlug}`, s);
  }

  // 2) Live catalogs (served from the 2-minute feed cache when warm)
  try {
    const live = await browseSources({ source: "all", mode: "popular", page: 1 });
    for (const item of live.items) {
      if (item.sourceId === sourceId && item.externalSlug === slug) continue;
      const key = `${item.sourceId}:${item.externalSlug}`;
      if (saved.has(key)) continue;
      const existing = pool.get(key);
      pool.set(key, existing ? { ...existing, ...item, id: existing.id ?? item.id } : item);
    }
  } catch {
    // cached pool alone is still usable
  }

  return pool;
}

function titleMatch(a: string, b: string): number {
  const ka = keywords(a);
  const kb = keywords(b);
  if (ka.size === 0 || kb.size === 0) return 0;
  let shared = 0;
  for (const w of ka) if (kb.has(w)) shared++;
  return shared / Math.min(ka.size, kb.size);
}

export async function getSuggestions(
  sourceId: SourceId,
  slug: string,
  options: { limit?: number; forceRefresh?: boolean } = {}
): Promise<{ items: SuggestedEntry[]; personalized: boolean; generatedAt: string }> {
  await ensureSeeded();
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 24);

  if (!options.forceRefresh) {
    const rows = await db
      .select()
      .from(suggestions)
      .where(eq(suggestions.sourceId, sourceId))
      .limit(500);
    const snap = rows.find((r) => r.externalSlug === slug);
    if (snap && Date.now() - snap.generatedAt.getTime() < SUGGESTION_TTL_MS) {
      return {
        items: ((snap.items as unknown as SuggestedEntry[]) ?? []).slice(0, limit),
        personalized: snap.personalized,
        generatedAt: snap.generatedAt.toISOString(),
      };
    }
  }

  // Target series
  const targetRow = (
    await db
      .select()
      .from(manga)
      .where(eq(manga.sourceId, sourceId))
      .limit(500)
  ).find((r) => r.externalSlug === slug);

  const target = targetRow
    ? rowToSummary(targetRow)
    : ({
        sourceId,
        externalSlug: slug,
        sourceUrl: "",
        title: slug,
        coverUrl: "",
        fallbackCover: pickFallbackCover(slug),
        author: "",
        status: "Ongoing",
        format: "Manga",
        genres: [],
        rating: 0,
        latestChapterText: "",
        latestChapterNum: 0,
        description: "",
      } as NormalizedMangaSummary);

  const taste = await tasteProfile();
  const pool = await loadPool(sourceId, slug);

  const targetGenres = new Set(target.genres.map((g) => g.trim().toLowerCase()));
  const targetWords = keywords(
    `${target.title} ${target.altTitles ?? ""} ${target.description ?? ""}`
  );
  const targetAuthorWords = keywords(target.author ?? "");
  const targetFormat = (target.format || "").toLowerCase();

  const scored: SuggestedEntry[] = [];

  for (const cand of pool.values()) {
    if (cand.sourceId === sourceId && cand.externalSlug === slug) continue;

    const candGenres = cand.genres.map((g) => g.trim().toLowerCase());
    const candGenreSet = new Set(candGenres);

    const matchedGenres = candGenres.filter((g) => targetGenres.has(g));
    const genreOverlap =
      targetGenres.size > 0 ? matchedGenres.length / targetGenres.size : 0;

    let tasteScore = 0;
    let tasteGenre: string | null = null;
    if (taste.hasLibrary && candGenres.length > 0) {
      let sum = 0;
      for (const g of candGenres) {
        const w = taste.genres.get(g) ?? 0;
        sum += w;
        if (w > 0 && !tasteGenre) tasteGenre = g;
      }
      tasteScore = Math.min(1, sum / (candGenres.length * 2.2));
    }

    const formatMatch = targetFormat && cand.format
      ? cand.format.toLowerCase() === targetFormat ? 1 : 0
      : 0;

    const candAuthorWords = keywords(cand.author ?? "");
    let authorShared = 0;
    for (const w of targetAuthorWords) if (candAuthorWords.has(w)) authorShared++;
    const authorMatch =
      targetAuthorWords.size > 0 && candAuthorWords.size > 0
        ? authorShared / Math.min(targetAuthorWords.size, candAuthorWords.size)
        : 0;

    const candWords = keywords(`${cand.title} ${cand.description ?? ""}`);
    let wordShared = 0;
    for (const w of targetWords) if (candWords.has(w)) wordShared++;
    const keywordMatch =
      targetWords.size > 0 && candWords.size > 0
        ? wordShared / Math.min(targetWords.size, candWords.size)
        : 0;

    const popularity =
      0.6 * (Math.min(5, Math.max(0, cand.rating || 0)) / 5) +
      0.4 * Math.min(1, Math.log1p(cand.latestChapterNum || 0) / Math.log1p(900));

    const sameSource = cand.sourceId === sourceId ? 0.5 : 0;
    const completedMatch =
      target.status === "Completed" && cand.status === "Completed" ? 0.35 : 0;

    const score =
      3.0 * genreOverlap +
      2.4 * tasteScore +
      2.0 * authorMatch +
      1.0 * formatMatch +
      0.95 * keywordMatch +
      1.2 * popularity +
      sameSource +
      completedMatch;

    if (score <= 0.25) continue;

    const srcName = (SOURCE_META[cand.sourceId] ?? SOURCE_META.mangakatana).name;
    let reason: string;
    if (authorMatch >= 0.5 && target.author) {
      reason = `Same author · ${(target.author || "Unknown").split(",")[0].trim()}`;
    } else if (matchedGenres.length >= 2) {
      reason = `Shares ${matchedGenres.length} genres · ${matchedGenres
        .slice(0, 2)
        .map((g) => g[0].toUpperCase() + g.slice(1))
        .join(", ")}`;
    } else if (tasteGenre) {
      reason = `Because you read ${tasteGenre[0].toUpperCase() + tasteGenre.slice(1)}`;
    } else if (matchedGenres.length === 1) {
      reason = `${matchedGenres[0][0].toUpperCase() + matchedGenres[0].slice(1)} pick on ${srcName}`;
    } else if (formatMatch) {
      reason = `Another ${cand.format} you may like`;
    } else {
      reason = `★${(cand.rating || 0).toFixed(1)} on ${srcName}`;
    }

    scored.push({
      score: Math.round(score * 100) / 100,
      reason,
      matchedGenres: matchedGenres.map((g) => g[0].toUpperCase() + g.slice(1)),
      manga: cand,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Keep the rail varied: at most half the picks from one provider
  const picked: SuggestedEntry[] = [];
  const perSource = new Map<string, number>();
  const cap = Math.max(3, Math.ceil(limit / 2));
  for (const round of [0, 1]) {
    for (const s of scored) {
      if (picked.length >= limit) break;
      if (picked.includes(s)) continue;
      const cnt = perSource.get(s.manga.sourceId) ?? 0;
      if (round === 0 && cnt >= cap) continue;
      perSource.set(s.manga.sourceId, cnt + 1);
      picked.push(s);
    }
  }

  const maxScore = picked[0]?.score || 1;
  const items = picked.slice(0, limit).map((p) => ({
    ...p,
    score: Math.round((p.score / maxScore) * 100),
  }));

  await db
    .insert(suggestions)
    .values({
      sourceId,
      externalSlug: slug,
      items: items as unknown as unknown[],
      personalized: taste.hasLibrary,
      generatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [suggestions.sourceId, suggestions.externalSlug],
      set: {
        items: items as unknown as unknown[],
        personalized: taste.hasLibrary,
        generatedAt: new Date(),
      },
    });

  return { items, personalized: taste.hasLibrary, generatedAt: new Date().toISOString() };
}

// keep ilike import meaningful for future keyword-only lookups
export async function findSimilarByTitle(title: string): Promise<NormalizedMangaSummary[]> {
  await ensureSeeded();
  const pattern = `%${title.trim()}%`;
  const rows = await db.select().from(manga).where(ilike(manga.title, pattern)).limit(12);
  return rows.map(rowToSummary);
}
