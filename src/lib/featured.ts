import { db } from "@/db";
import { featuredSnapshots } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeeded } from "./bootstrap";
import { browseSources } from "./sources";
import { SOURCE_META, isValidSourceId, type NormalizedMangaSummary, type SourceId } from "./types";

export const FEATURED_RANGES = ["today", "month", "year", "all"] as const;
export type FeaturedRange = (typeof FEATURED_RANGES)[number];

export const RANGE_LABELS: Record<FeaturedRange, string> = {
  today: "Trending Today",
  month: "This Month",
  year: "This Year",
  all: "All Time",
};

export interface FeaturedEntry {
  rank: number;
  score: number;
  reason: string;
  ageMinutes: number | null;
  ageLabel: string;
  popularRank: number;
  latestRank: number;
  manga: NormalizedMangaSummary;
}

export interface FeaturedPayload {
  range: FeaturedRange;
  entries: FeaturedEntry[];
  stats: {
    candidates: number;
    liveSources: string[];
    cachedSources: string[];
    generatedAt: string;
    ageMs: number;
    perSource: Record<string, number>;
  };
}

/** Snapshot freshness: "today" churns fast, longer windows are stable. */
const TTL_MS: Record<FeaturedRange, number> = {
  today: 20 * 60 * 1000,
  month: 6 * 60 * 60 * 1000,
  year: 6 * 60 * 60 * 1000,
  all: 6 * 60 * 60 * 1000,
};

/**
 * Parse a human "updated" string from any source into minutes-old.
 * Handles "Added 6 minutes", "12 hours, 39 minutes", "4 days, 3 hours Ago",
 * "1d ago", "Today", and absolute dates like "Aug-03-2018".
 */
export function parseAgeMinutes(raw?: string): number | null {
  if (!raw) return null;
  const t = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (!t || t === "—") return null;
  if (/\btoday\b/.test(t)) return 30;
  if (/\bjust now\b|\bright now\b/.test(t)) return 1;

  let total = 0;
  let matched = false;
  const longUnits: Array<[RegExp, number]> = [
    [/(\d+)\s*minute/, 1],
    [/(\d+)\s*hour/, 60],
    [/(\d+)\s*day/, 1440],
    [/(\d+)\s*week/, 10080],
    [/(\d+)\s*month/, 43200],
    [/(\d+)\s*year/, 525600],
  ];
  for (const [re, mult] of longUnits) {
    const m = t.match(re);
    if (m) {
      total += Number(m[1]) * mult;
      matched = true;
    }
  }
  if (matched) return total;

  const shortForms: Array<[RegExp, number]> = [
    [/(\d+)\s*mo\b/, 43200],
    [/(\d+)\s*w\b/, 10080],
    [/(\d+)\s*d\b/, 1440],
    [/(\d+)\s*h\b/, 60],
    [/(\d+)\s*min\b/, 1],
    [/(\d+)\s*m\b/, 1],
    [/(\d+)\s*y\b/, 525600],
  ];
  for (const [re, mult] of shortForms) {
    const m = t.match(re);
    if (m) {
      total += Number(m[1]) * mult;
      matched = true;
    }
  }
  if (matched) return total;

  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return Math.max(0, Math.round((Date.now() - parsed) / 60000));
  }
  return null;
}

export function formatAge(minutes: number | null): string {
  if (minutes === null) return "Recently";
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${Math.round(minutes)}m ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)}h ago`;
  const days = hours / 24;
  if (days < 31) return `${Math.round(days)}d ago`;
  const months = days / 30.44;
  if (months < 12) return `${Math.round(months)}mo ago`;
  return `${(months / 12).toFixed(1)}y ago`;
}

interface Candidate {
  key: string;
  manga: NormalizedMangaSummary;
  popularRank: number;
  latestRank: number;
  ageMinutes: number | null;
  live: boolean;
}

const invRank = (r: number) => (r > 0 ? 1 / r : 0);

const qualityOf = (m: NormalizedMangaSummary) =>
  0.6 * (Math.min(5, Math.max(0, m.rating || 0)) / 5) +
  0.4 * Math.min(1, Math.log1p(m.latestChapterNum || 0) / Math.log1p(900));

async function collectCandidates(force: boolean): Promise<{
  candidates: Candidate[];
  liveSources: string[];
  cachedSources: string[];
}> {
  const [pop, latest] = await Promise.all([
    browseSources({ source: "all", mode: "popular", page: 1, forceRefresh: force }),
    browseSources({ source: "all", mode: "latest", page: 1, forceRefresh: force }),
  ]);

  const map = new Map<string, Candidate>();

  const assignRanks = (
    items: NormalizedMangaSummary[],
    field: "popularRank" | "latestRank",
    liveSet: Set<string>
  ) => {
    const perSource = new Map<string, number>();
    for (const item of items) {
      const sid = item.sourceId;
      const next = (perSource.get(sid) ?? 0) + 1;
      perSource.set(sid, next);
      const key = `${sid}:${item.externalSlug}`;
      const existing = map.get(key);
      const age =
        parseAgeMinutes(item.updatedText) ?? parseAgeMinutes(item.latestChapterText);
      if (existing) {
        existing[field] = next;
        if (existing.ageMinutes === null && age !== null) existing.ageMinutes = age;
        existing.live = existing.live || liveSet.has(sid);
      } else {
        map.set(key, {
          key,
          manga: item,
          popularRank: field === "popularRank" ? next : 0,
          latestRank: field === "latestRank" ? next : 0,
          ageMinutes: age,
          live: liveSet.has(sid),
        });
      }
    }
  };

  const popLive = new Set(
    Object.entries(pop.sourceStatus)
      .filter(([, v]) => v.live)
      .map(([k]) => k)
  );
  const latestLive = new Set(
    Object.entries(latest.sourceStatus)
      .filter(([, v]) => v.live)
      .map(([k]) => k)
  );

  assignRanks(pop.items, "popularRank", popLive);
  assignRanks(latest.items, "latestRank", latestLive);

  const liveSources = Array.from(new Set([...popLive, ...latestLive])).filter(isValidSourceId);
  const liveSet = new Set<string>(liveSources);
  const cachedSources = Object.keys(pop.sourceStatus).filter((s) => !liveSet.has(s));

  return { candidates: Array.from(map.values()), liveSources, cachedSources };
}

function buildReason(c: Candidate, range: FeaturedRange): string {
  const srcName = (SOURCE_META[c.manga.sourceId] ?? SOURCE_META.mangakatana).name;
  const age = formatAge(c.ageMinutes);

  if (range === "today") {
    if (c.latestRank > 0 && c.latestRank <= 5) return `#${c.latestRank} fresh drop on ${srcName} · ${age}`;
    if (c.ageMinutes !== null) return `Updated ${age} on ${srcName}`;
    return `Just updated on ${srcName}`;
  }
  if (range === "month") {
    if (c.popularRank > 0 && c.popularRank <= 10) return `#${c.popularRank} on ${srcName} · updated ${age}`;
    return `Active this month · ${c.manga.latestChapterText || "ongoing"}`;
  }
  if (range === "year") {
    const ch = c.manga.latestChapterNum;
    if (ch > 0) return `★${c.manga.rating.toFixed(1)} · ${Math.round(ch)} chapters on ${srcName}`;
    return `★${c.manga.rating.toFixed(1)} · ${srcName} staple`;
  }
  if (c.popularRank > 0) return `All-time #${c.popularRank} on ${srcName}`;
  return `★${c.manga.rating.toFixed(1)} · ${srcName} classic`;
}

function scoreRange(c: Candidate, range: FeaturedRange): number | null {
  const q = qualityOf(c.manga);
  const pop = invRank(c.popularRank);
  const latest = invRank(c.latestRank);
  const age = c.ageMinutes;
  const year = new Date().getFullYear();
  const mangaYear = c.manga.year ?? null;

  switch (range) {
    case "today": {
      // Must have moved within the last 24h (or sit atop a source's live "latest" feed)
      const fresh = age !== null && age <= 1440;
      const topOfLatest = c.latestRank > 0 && c.latestRank <= 12;
      if (!fresh && !topOfLatest) return null;
      const decay = age !== null ? Math.exp(-age / 720) : 0.35;
      return 1.15 * latest * decay + 0.42 * q + 0.3 * pop + (fresh ? 0.18 : 0);
    }
    case "month": {
      const within = age === null || age <= 44640; // 31 days
      if (!within) return null;
      const decay = age !== null ? Math.exp(-age / 20160) : 0.4;
      return 0.62 * pop + 0.55 * latest * decay + 0.48 * q;
    }
    case "year": {
      const within = age === null || age <= 525600;
      const recentYear = mangaYear === null || mangaYear >= year - 2;
      if (!within && !recentYear) return null;
      return 0.85 * pop + 0.62 * q + 0.18 * latest + (recentYear ? 0.12 : 0);
    }
    case "all":
    default:
      return 1.0 * pop + 0.9 * q + 0.12 * latest + (c.manga.isLive ? 0.05 : 0);
  }
}

function rankEntries(candidates: Candidate[], range: FeaturedRange, limit = 24): FeaturedEntry[] {
  const scored: Array<{ c: Candidate; score: number }> = [];
  for (const c of candidates) {
    const score = scoreRange(c, range);
    if (score === null || score <= 0) continue;
    scored.push({ c, score });
  }
  scored.sort((a, b) => b.score - a.score);

  // Interleave so no single provider monopolises the top of the board
  const picked: Array<{ c: Candidate; score: number }> = [];
  const used = new Set<string>();
  const perSource = new Map<string, number>();
  const cap = Math.max(3, Math.ceil(limit / 2));

  for (const round of [0, 1]) {
    for (const item of scored) {
      if (picked.length >= limit) break;
      if (used.has(item.c.key)) continue;
      const sid = item.c.manga.sourceId;
      const count = perSource.get(sid) ?? 0;
      if (round === 0 && count >= cap) continue;
      used.add(item.c.key);
      perSource.set(sid, count + 1);
      picked.push(item);
    }
  }

  const maxScore = picked[0]?.score || 1;
  return picked.map((item, idx) => ({
    rank: idx + 1,
    score: Math.round((item.score / maxScore) * 100),
    reason: buildReason(item.c, range),
    ageMinutes: item.c.ageMinutes,
    ageLabel: formatAge(item.c.ageMinutes),
    popularRank: item.c.popularRank,
    latestRank: item.c.latestRank,
    manga: item.c.manga,
  }));
}

export async function getFeatured(
  range: FeaturedRange,
  options: { forceRefresh?: boolean; sourceFilter?: string } = {}
): Promise<FeaturedPayload> {
  await ensureSeeded();
  const ttl = TTL_MS[range];

  if (!options.forceRefresh) {
    const rows = await db
      .select()
      .from(featuredSnapshots)
      .where(eq(featuredSnapshots.range, range))
      .limit(1);
    const snap = rows[0];
    if (snap && Date.now() - snap.generatedAt.getTime() < ttl) {
      const all = (snap.items as unknown as FeaturedEntry[]) ?? [];
      const entries = filterBySource(all, options.sourceFilter);
      return {
        range,
        entries: entries.map((e, i) => ({ ...e, rank: i + 1 })),
        stats: {
          ...emptyStats(),
          ...(snap.stats as FeaturedPayload["stats"]),
          generatedAt: snap.generatedAt.toISOString(),
          ageMs: Date.now() - snap.generatedAt.getTime(),
        },
      };
    }
  }

  const { candidates, liveSources, cachedSources } = await collectCandidates(
    Boolean(options.forceRefresh)
  );
  const entries = rankEntries(candidates, range, 30);

  const perSource: Record<string, number> = {};
  for (const e of entries) {
    perSource[e.manga.sourceId] = (perSource[e.manga.sourceId] ?? 0) + 1;
  }

  const generatedAt = new Date();
  const stats: FeaturedPayload["stats"] = {
    candidates: candidates.length,
    liveSources,
    cachedSources,
    generatedAt: generatedAt.toISOString(),
    ageMs: 0,
    perSource,
  };

  await db
    .insert(featuredSnapshots)
    .values({
      range,
      items: entries as unknown as unknown[],
      stats: stats as unknown as Record<string, unknown>,
      generatedAt,
    })
    .onConflictDoUpdate({
      target: featuredSnapshots.range,
      set: { items: entries as unknown as unknown[], stats: stats as unknown as Record<string, unknown>, generatedAt },
    });

  const filtered = filterBySource(entries, options.sourceFilter);
  return {
    range,
    entries: filtered.map((e, i) => ({ ...e, rank: i + 1 })),
    stats,
  };
}

function emptyStats(): FeaturedPayload["stats"] {
  return {
    candidates: 0,
    liveSources: [],
    cachedSources: [],
    generatedAt: new Date().toISOString(),
    ageMs: 0,
    perSource: {},
  };
}

function filterBySource(entries: FeaturedEntry[], sourceFilter?: string): FeaturedEntry[] {
  if (!sourceFilter || sourceFilter === "all") return entries;
  if (!isValidSourceId(sourceFilter)) return entries;
  const sid: SourceId = sourceFilter;
  return entries.filter((e) => e.manga.sourceId === sid);
}
