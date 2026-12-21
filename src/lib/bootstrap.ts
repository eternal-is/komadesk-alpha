import { db } from "@/db";
import {
  appMeta,
  chapters,
  libraryItems,
  manga,
  readingHistory,
  readingProgress,
  readerSettings,
  sources,
} from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { SEED_MANGA, SEED_SOURCES } from "./seed-data";

/**
 * Bump this whenever the seeding contract changes.
 * v2 — the Library is now strictly user-curated: all pre-seeded library items,
 *      reading progress and history are purged so it only contains saved manga.
 */
const SEED_SCHEMA_VERSION = "2";

const globalForSeed = globalThis as typeof globalThis & {
  __komadeskSeededPromise?: Promise<void>;
};

async function readMeta(key: string): Promise<string | null> {
  const rows = await db
    .select({ value: appMeta.value })
    .from(appMeta)
    .where(eq(appMeta.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

async function writeMeta(key: string, value: string): Promise<void> {
  await db
    .insert(appMeta)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value, updatedAt: new Date() },
    });
}

/**
 * The Library is reserved for manga the reader actually saves. Wipe any
 * hardcoded/demo library state left over from earlier seed versions.
 */
async function purgeDemoLibraryState(): Promise<number> {
  const before = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(libraryItems);
  const removed = before[0]?.count ?? 0;

  await db.delete(readingHistory);
  await db.delete(readingProgress);
  await db.delete(libraryItems);
  // Every chapter starts unread again — read state is earned by reading
  await db.update(chapters).set({ isRead: false, readAt: null });
  return removed;
}

async function runSeed(): Promise<void> {
  // 1. Sources
  for (const src of SEED_SOURCES) {
    await db
      .insert(sources)
      .values({ ...src, lastCheckedAt: new Date(), updatedAt: new Date() })
      .onConflictDoNothing({ target: sources.id });
  }

  // 2. Global reader settings singleton
  await db
    .insert(readerSettings)
    .values({ id: 1 })
    .onConflictDoNothing({ target: readerSettings.id });

  // 3. Version gate: purge demo library state once after upgrading the seed
  const version = await readMeta("seed_schema_version");
  if (version !== SEED_SCHEMA_VERSION) {
    const purged = await purgeDemoLibraryState();
    await writeMeta("seed_schema_version", SEED_SCHEMA_VERSION);
    if (purged > 0) {
      await writeMeta(
        "library_reset_at",
        new Date().toISOString()
      );
    }
  }

  // 4. Seed the browse catalog (manga + chapters only — never the library)
  const countRes = await db.select({ count: sql<number>`count(*)::int` }).from(manga);
  if ((countRes[0]?.count ?? 0) > 0) {
    return;
  }

  const now = Date.now();

  for (const item of SEED_MANGA) {
    const [insertedManga] = await db
      .insert(manga)
      .values({
        sourceId: item.sourceId,
        externalSlug: item.externalSlug,
        sourceUrl: item.sourceUrl,
        title: item.title,
        altTitles: item.altTitles,
        author: item.author,
        artist: item.artist,
        description: item.description,
        coverUrl: item.coverUrl,
        fallbackCover: item.fallbackCover,
        status: item.status,
        format: item.format,
        genres: item.genres,
        rating: item.rating,
        year: item.year,
        latestChapterText: item.latestChapterText,
        latestChapterNum: item.latestChapterNum,
        isLiveSynced: false,
        isShowcase: item.isShowcase,
        cachedAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    const mangaRow =
      insertedManga ??
      (
        await db
          .select()
          .from(manga)
          .where(
            and(eq(manga.sourceId, item.sourceId), eq(manga.externalSlug, item.externalSlug))
          )
          .limit(1)
      )[0];

    if (!mangaRow) continue;

    for (const ch of item.chapters) {
      await db
        .insert(chapters)
        .values({
          mangaId: mangaRow.id,
          externalId: ch.externalId,
          sourceUrl: ch.sourceUrl,
          chapterNumber: ch.chapterNumber,
          chapterLabel: ch.chapterLabel,
          title: ch.title,
          scanlator: ch.scanlator,
          publishedText: ch.publishedText,
          publishedAt: new Date(now - ch.daysAgo * 24 * 60 * 60 * 1000),
          pageCount: ch.pages ? ch.pages.length : 0,
          pagesCache: ch.pages ?? null,
          isRead: false,
          readAt: null,
        })
        .onConflictDoNothing();
    }
  }

  await writeMeta("catalog_seeded_at", new Date().toISOString());
}

export async function ensureSeeded(): Promise<void> {
  if (!globalForSeed.__komadeskSeededPromise) {
    globalForSeed.__komadeskSeededPromise = runSeed().catch((err) => {
      globalForSeed.__komadeskSeededPromise = undefined;
      throw err;
    });
  }
  await globalForSeed.__komadeskSeededPromise;
}

export async function recalculateLibraryUnread(mangaId: number): Promise<void> {
  const counts = await db
    .select({
      total: sql<number>`count(*)::int`,
      unread: sql<number>`count(*) filter (where ${chapters.isRead} = false)::int`,
    })
    .from(chapters)
    .where(eq(chapters.mangaId, mangaId));

  await db
    .update(libraryItems)
    .set({
      totalChapters: counts[0]?.total ?? 0,
      unreadCount: counts[0]?.unread ?? 0,
    })
    .where(eq(libraryItems.mangaId, mangaId));
}
