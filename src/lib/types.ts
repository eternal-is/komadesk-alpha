import { z } from "zod";

export const SOURCE_IDS = ["mangahub", "mangageko", "mangakatana"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

export const READING_STATUSES = [
  "reading",
  "plan_to_read",
  "completed",
  "on_hold",
  "dropped",
] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];

export const READING_MODES = ["long_strip", "single_page", "double_page"] as const;
export type ReadingMode = (typeof READING_MODES)[number];

export const READING_DIRECTIONS = ["rtl", "ltr"] as const;
export type ReadingDirection = (typeof READING_DIRECTIONS)[number];

export const FIT_MODES = ["fit_width", "fit_height", "original"] as const;
export type FitMode = (typeof FIT_MODES)[number];

export interface SourceMeta {
  id: SourceId;
  name: string;
  displayAlias: string;
  badgeCode: string;
  accentColor: string;
  badgeClass: string;
  dotClass: string;
  baseUrl: string;
  refererUrl: string;
  description: string;
}

export const SOURCE_META: Record<SourceId, SourceMeta> = {
  mangahub: {
    id: "mangahub",
    name: "MangaHub",
    displayAlias: "mangahub.io",
    badgeCode: "MH",
    accentColor: "#FF5722",
    badgeClass: "bg-[#FF5722]/15 text-[#FF7A50] border-[#FF5722]/35",
    dotClass: "bg-[#FF5722]",
    baseUrl: "https://mangahub.io",
    refererUrl: "https://mangahub.io/",
    description: "GraphQL & catalog connector (supports x-mhub-access token + offline showcase cache)",
  },
  mangageko: {
    id: "mangageko",
    name: "MangaGeko",
    displayAlias: "mgeko.cc",
    badgeCode: "MG",
    accentColor: "#22C55E",
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
    dotClass: "bg-emerald-400",
    baseUrl: "https://www.mgeko.cc",
    refererUrl: "https://www.mgeko.cc/",
    description: "Fast-updating Manhwa, Manhua & Manga live HTML connector",
  },
  mangakatana: {
    id: "mangakatana",
    name: "MangaKatana",
    displayAlias: "mangakatana.com",
    badgeCode: "MK",
    accentColor: "#38BDF8",
    badgeClass: "bg-sky-500/15 text-sky-400 border-sky-500/35",
    dotClass: "bg-sky-400",
    baseUrl: "https://mangakatana.com",
    refererUrl: "https://mangakatana.com/",
    description: "High-res Japanese Manga & Seinen live connector (MangaKakatana)",
  },
};

export const STATUS_LABELS: Record<ReadingStatus, string> = {
  reading: "Reading",
  plan_to_read: "Plan to Read",
  completed: "Completed",
  on_hold: "On Hold",
  dropped: "Dropped",
};

export interface NormalizedMangaSummary {
  id?: number;
  sourceId: SourceId;
  externalSlug: string;
  sourceUrl: string;
  title: string;
  coverUrl: string;
  fallbackCover: string;
  author?: string;
  altTitles?: string;
  status: string;
  format: string;
  genres: string[];
  rating: number;
  year?: number | null;
  latestChapterText: string;
  latestChapterNum: number;
  description?: string;
  updatedText?: string;
  isLive?: boolean;
  inLibrary?: boolean;
  readingStatus?: ReadingStatus | null;
  unreadCount?: number;
}

export interface NormalizedChapter {
  id?: number;
  externalId: string;
  sourceUrl: string;
  chapterNumber: number;
  chapterLabel: string;
  title: string;
  scanlator: string;
  publishedText: string;
  pageCount: number;
  isRead?: boolean;
  pageIndex?: number;
  totalPages?: number;
  completed?: boolean;
}

export interface NormalizedMangaDetail extends NormalizedMangaSummary {
  altTitles: string;
  artist: string;
  year: number | null;
  chapters: NormalizedChapter[];
  liveFetchMode: "live" | "cached" | "fallback";
  liveMessage?: string;
}

export interface ReaderSettingsDTO {
  id: number;
  readingMode: ReadingMode;
  readingDirection: ReadingDirection;
  fitMode: FitMode;
  maxWidthPx: number;
  zoomPercent: number;
  pageGapPx: number;
  doublePageOffset: boolean;
  preloadCount: number;
  brightness: number;
  warmTint: boolean;
  autoHideHud: boolean;
  showPageNumberBadge: boolean;
  sidebarCollapsed: boolean;
}

export const DEFAULT_READER_SETTINGS: ReaderSettingsDTO = {
  id: 1,
  readingMode: "long_strip",
  readingDirection: "rtl",
  fitMode: "fit_width",
  maxWidthPx: 980,
  zoomPercent: 100,
  pageGapPx: 6,
  doublePageOffset: true,
  preloadCount: 4,
  brightness: 100,
  warmTint: false,
  autoHideHud: true,
  showPageNumberBadge: true,
  sidebarCollapsed: false,
};

export const libraryMutateSchema = z.object({
  sourceId: z.enum(SOURCE_IDS),
  externalSlug: z.string().min(1).max(300),
  readingStatus: z.enum(READING_STATUSES).optional().default("reading"),
  category: z.string().min(1).max(60).optional().default("Default"),
  favorite: z.boolean().optional(),
  // Optional metadata to upsert if the manga hasn't been cached yet
  title: z.string().optional(),
  coverUrl: z.string().optional(),
  sourceUrl: z.string().optional(),
  author: z.string().optional(),
  status: z.string().optional(),
  format: z.string().optional(),
  genres: z.array(z.string()).optional(),
  latestChapterText: z.string().optional(),
  latestChapterNum: z.number().optional(),
});

export const libraryPatchSchema = z.object({
  readingStatus: z.enum(READING_STATUSES).optional(),
  category: z.string().min(1).max(60).optional(),
  favorite: z.boolean().optional(),
  preferredMode: z.enum(READING_MODES).nullable().optional(),
  preferredDirection: z.enum(READING_DIRECTIONS).nullable().optional(),
  preferredFit: z.enum(FIT_MODES).nullable().optional(),
});

export const progressSaveSchema = z.object({
  sourceId: z.enum(SOURCE_IDS),
  externalSlug: z.string().min(1),
  chapterExternalId: z.string().min(1),
  chapterLabel: z.string().optional(),
  chapterTitle: z.string().optional(),
  pageIndex: z.number().int().min(0),
  totalPages: z.number().int().min(1),
  scrollRatio: z.number().min(0).max(1).optional().default(0),
  completed: z.boolean().optional(),
});

export const chapterMarkSchema = z.object({
  sourceId: z.enum(SOURCE_IDS),
  externalSlug: z.string().min(1),
  chapterExternalIds: z.array(z.string()).optional(),
  markAll: z.boolean().optional(),
  upToChapterNumber: z.number().optional(),
  isRead: z.boolean(),
});

export const settingsPatchSchema = z.object({
  readingMode: z.enum(READING_MODES).optional(),
  readingDirection: z.enum(READING_DIRECTIONS).optional(),
  fitMode: z.enum(FIT_MODES).optional(),
  maxWidthPx: z.number().int().min(480).max(1920).optional(),
  zoomPercent: z.number().int().min(50).max(180).optional(),
  pageGapPx: z.number().int().min(0).max(48).optional(),
  doublePageOffset: z.boolean().optional(),
  preloadCount: z.number().int().min(1).max(12).optional(),
  brightness: z.number().int().min(40).max(120).optional(),
  warmTint: z.boolean().optional(),
  autoHideHud: z.boolean().optional(),
  showPageNumberBadge: z.boolean().optional(),
  sidebarCollapsed: z.boolean().optional(),
});

export const sourcePatchSchema = z.object({
  id: z.enum(SOURCE_IDS),
  enabled: z.boolean().optional(),
  baseUrl: z.string().url().optional(),
  apiUrl: z.string().url().nullable().optional(),
  refererUrl: z.string().url().optional(),
  authToken: z.string().max(500).nullable().optional(),
  customCookie: z.string().max(4000).nullable().optional(),
});

export function isValidSourceId(value: string): value is SourceId {
  return (SOURCE_IDS as readonly string[]).includes(value);
}

/**
 * Resolve any cover or page image URL into a safe local path or Referer-proxied endpoint.
 */
export function toProxiedImageUrl(url: string, sourceId: SourceId): string {
  if (!url) return "/images/cover-kurogane.png";
  if (url.startsWith("/images/") || url.startsWith("/api/proxy/image")) {
    return url;
  }
  return `/api/proxy/image?source=${encodeURIComponent(sourceId)}&url=${encodeURIComponent(url)}`;
}

/**
 * Parse a direct manga URL pasted by the user into { sourceId, externalSlug }.
 */
export function parseDirectMangaUrl(
  rawUrl: string
): { sourceId: SourceId; externalSlug: string } | null {
  try {
    const trimmed = rawUrl.trim();
    const u = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    const host = u.hostname.toLowerCase();
    const parts = u.pathname.split("/").filter(Boolean);

    if (host.includes("mangakatana")) {
      const idx = parts.indexOf("manga");
      if (idx !== -1 && parts[idx + 1]) {
        return { sourceId: "mangakatana", externalSlug: parts[idx + 1] };
      }
    }
    if (host.includes("mgeko") || host.includes("mangageko")) {
      const idx = parts.indexOf("manga");
      if (idx !== -1 && parts[idx + 1]) {
        return { sourceId: "mangageko", externalSlug: parts[idx + 1] };
      }
    }
    if (host.includes("mangahub")) {
      const idx = parts.indexOf("manga");
      if (idx !== -1 && parts[idx + 1]) {
        return { sourceId: "mangahub", externalSlug: parts[idx + 1] };
      }
    }
    return null;
  } catch {
    return null;
  }
}
