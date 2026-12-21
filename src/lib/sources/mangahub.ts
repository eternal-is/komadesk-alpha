import type { SourceRow } from "@/db/schema";
import type {
  NormalizedChapter,
  NormalizedMangaDetail,
  NormalizedMangaSummary,
} from "@/lib/types";
import { formatChapterLabel, pickFallbackCover, safeFetchText } from "./utils";

const THUMB_CDN = "https://thumb.mghcdn.com/";
const IMG_CDN = "https://imgx.mghcdn.com/";

interface MangaHubSearchItem {
  id?: number;
  title?: string;
  slug?: string;
  image?: string;
  author?: string;
  status?: string;
  genres?: string;
  latestChapter?: number;
  description?: string;
}

async function queryMangaHubGraphQL<T>(
  source: SourceRow,
  query: string
): Promise<{ data: T | null; latencyMs: number; status: number; error?: string }> {
  const endpoint = source.apiUrl || "https://api.mghcdn.com/graphql";
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (source.authToken && source.authToken.trim().length > 0) {
    headers["x-mhub-access"] = source.authToken.trim();
  }

  const res = await safeFetchText(endpoint, {
    method: "POST",
    body: JSON.stringify({ query }),
    referer: source.refererUrl,
    origin: source.baseUrl.replace(/\/$/, ""),
    cookie: source.customCookie,
    headers,
    timeoutMs: 5500,
  });

  if (!res.ok) {
    return {
      data: null,
      latencyMs: res.latencyMs,
      status: res.status,
      error: res.error || `HTTP ${res.status}`,
    };
  }

  try {
    const parsed = JSON.parse(res.text) as { data?: T; errors?: Array<{ message: string }> };
    if (parsed.data) {
      return { data: parsed.data, latencyMs: res.latencyMs, status: res.status };
    }
    return {
      data: null,
      latencyMs: res.latencyMs,
      status: res.status,
      error: parsed.errors?.[0]?.message || "Empty GraphQL response",
    };
  } catch {
    return {
      data: null,
      latencyMs: res.latencyMs,
      status: res.status,
      error: "MangaHub requires x-mhub-access token (Cloudflare/API gate active)",
    };
  }
}

function mapSearchItem(item: MangaHubSearchItem, baseUrl: string): NormalizedMangaSummary | null {
  if (!item.slug || !item.title) return null;
  const coverUrl = item.image
    ? item.image.startsWith("http")
      ? item.image
      : `${THUMB_CDN}${item.image.replace(/^\/+/, "")}`
    : pickFallbackCover(item.slug);

  const genres = item.genres
    ? item.genres
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean)
    : [];

  const num = Number(item.latestChapter ?? 0);

  return {
    sourceId: "mangahub",
    externalSlug: item.slug,
    sourceUrl: `${baseUrl.replace(/\/$/, "")}/manga/${item.slug}`,
    title: item.title,
    coverUrl,
    fallbackCover: pickFallbackCover(item.slug),
    author: item.author || "Unknown",
    status: item.status === "completed" ? "Completed" : "Ongoing",
    format: genres.some((g) => /manhwa|webtoon/i.test(g)) ? "Manhwa" : "Manga",
    genres: genres.slice(0, 6),
    rating: 4.8,
    latestChapterText: num > 0 ? formatChapterLabel(num) : "Latest",
    latestChapterNum: num,
    description: item.description || "",
    isLive: true,
  };
}

export async function browseMangaHub(
  source: SourceRow,
  mode: "popular" | "latest",
  page = 1,
  genre?: string
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  // Only hit GraphQL live if an access token or custom cookie is configured, otherwise fail fast
  if (!source.authToken && !source.customCookie) {
    return {
      items: [],
      latencyMs: 0,
      live: false,
      error: "Cloudflare protected — showing indexed MangaHub catalog (add x-mhub-access token in Sources for live GraphQL)",
    };
  }

  const offset = (Math.max(1, page) - 1) * 24;
  const order = mode === "popular" ? "POPULAR" : "LATEST";
  const genreArg = genre && genre !== "all" ? genre.toLowerCase().replace(/\s+/g, "-") : "all";
  const gql = `{ search(x:m01,q:"",genre:"${genreArg}",mod:${order},limit:24,offset:${offset}){ rows{ id title slug image author status genres latestChapter } } }`;

  const res = await queryMangaHubGraphQL<{ search?: { rows?: MangaHubSearchItem[] } }>(source, gql);
  const rows = res.data?.search?.rows ?? [];
  const items = rows
    .map((r) => mapSearchItem(r, source.baseUrl))
    .filter((x): x is NormalizedMangaSummary => x !== null);

  return {
    items,
    latencyMs: res.latencyMs,
    live: items.length > 0,
    error: res.error,
  };
}

export async function searchMangaHub(
  source: SourceRow,
  query: string,
  page = 1
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  if (!source.authToken && !source.customCookie) {
    return {
      items: [],
      latencyMs: 0,
      live: false,
      error: "Serving indexed MangaHub catalog (configure x-mhub-access token for live GraphQL)",
    };
  }

  const safeQ = query.replace(/["\\]/g, "").trim();
  const offset = (Math.max(1, page) - 1) * 24;
  const gql = `{ search(x:m01,q:"${safeQ}",genre:"all",mod:POPULAR,limit:24,offset:${offset}){ rows{ id title slug image author status genres latestChapter } } }`;

  const res = await queryMangaHubGraphQL<{ search?: { rows?: MangaHubSearchItem[] } }>(source, gql);
  const rows = res.data?.search?.rows ?? [];
  const items = rows
    .map((r) => mapSearchItem(r, source.baseUrl))
    .filter((x): x is NormalizedMangaSummary => x !== null);

  return {
    items,
    latencyMs: res.latencyMs,
    live: items.length > 0,
    error: res.error,
  };
}

export async function getMangaHubDetail(
  source: SourceRow,
  slug: string
): Promise<{ detail: NormalizedMangaDetail | null; latencyMs: number; error?: string }> {
  if (!source.authToken && !source.customCookie) {
    return { detail: null, latencyMs: 0, error: "Indexed cache active" };
  }

  const safeSlug = slug.replace(/["\\]/g, "");
  const gql = `{ manga(x:m01,slug:"${safeSlug}"){ id title alternativeTitle slug image author artist status genres description latestChapter chapters{ id number title slug date } } }`;

  const res = await queryMangaHubGraphQL<{
    manga?: {
      title: string;
      alternativeTitle?: string;
      slug: string;
      image?: string;
      author?: string;
      artist?: string;
      status?: string;
      genres?: string;
      description?: string;
      latestChapter?: number;
      chapters?: Array<{
        number: number;
        title?: string;
        slug?: string;
        date?: string;
      }>;
    };
  }>(source, gql);

  const m = res.data?.manga;
  if (!m) {
    return { detail: null, latencyMs: res.latencyMs, error: res.error };
  }

  const base = source.baseUrl.replace(/\/$/, "");
  const coverUrl = m.image
    ? m.image.startsWith("http")
      ? m.image
      : `${THUMB_CDN}${m.image.replace(/^\/+/, "")}`
    : pickFallbackCover(slug);

  const genres = m.genres
    ? m.genres
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean)
    : [];

  const chapters: NormalizedChapter[] = (m.chapters ?? [])
    .map((c) => {
      const extId = c.slug || `chapter-${c.number}`;
      return {
        externalId: extId,
        sourceUrl: `${base}/chapter/${slug}/${extId}`,
        chapterNumber: Number(c.number) || 0,
        chapterLabel: formatChapterLabel(Number(c.number) || 0),
        title: c.title || `Chapter ${c.number}`,
        scanlator: "MangaHub",
        publishedText: c.date ? c.date.slice(0, 10) : "",
        pageCount: 0,
      };
    })
    .sort((a, b) => b.chapterNumber - a.chapterNumber);

  return {
    detail: {
      sourceId: "mangahub",
      externalSlug: slug,
      sourceUrl: `${base}/manga/${slug}`,
      title: m.title,
      altTitles: m.alternativeTitle || "",
      author: m.author || "Unknown",
      artist: m.artist || "",
      description: m.description || "",
      coverUrl,
      fallbackCover: pickFallbackCover(slug),
      status: m.status === "completed" ? "Completed" : "Ongoing",
      format: genres.some((g) => /manhwa|webtoon/i.test(g)) ? "Manhwa" : "Manga",
      genres,
      rating: 4.8,
      year: null,
      latestChapterText: chapters[0]?.chapterLabel || formatChapterLabel(m.latestChapter ?? 0),
      latestChapterNum: chapters[0]?.chapterNumber || Number(m.latestChapter ?? 0),
      chapters,
      isLive: true,
      liveFetchMode: "live",
    },
    latencyMs: res.latencyMs,
  };
}

export async function getMangaHubPages(
  source: SourceRow,
  slug: string,
  chapterId: string
): Promise<{ pages: string[]; latencyMs: number; live: boolean; error?: string }> {
  if (!source.authToken && !source.customCookie) {
    return { pages: [], latencyMs: 0, live: false, error: "Indexed cache active" };
  }

  const safeSlug = slug.replace(/["\\]/g, "");
  const numMatch = chapterId.match(/(\d+(?:\.\d+)?)/);
  const num = numMatch ? Number.parseFloat(numMatch[1]) : 1;
  const gql = `{ chapter(x:m01,slug:"${safeSlug}",number:${num}){ pages } }`;

  const res = await queryMangaHubGraphQL<{ chapter?: { pages?: string } }>(source, gql);
  const rawPages = res.data?.chapter?.pages;
  if (!rawPages) {
    return { pages: [], latencyMs: res.latencyMs, live: false, error: res.error };
  }

  try {
    const parsed = JSON.parse(rawPages) as { p?: string; i?: string[] } | Record<string, string>;
    let pages: string[] = [];
    if (Array.isArray((parsed as { i?: string[] }).i)) {
      const prefix = (parsed as { p?: string }).p || "";
      pages = ((parsed as { i: string[] }).i).map((img) => `${IMG_CDN}${prefix}${img}`);
    } else {
      pages = Object.keys(parsed)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => {
          const v = (parsed as Record<string, string>)[k];
          return v.startsWith("http") ? v : `${IMG_CDN}${v.replace(/^\/+/, "")}`;
        });
    }
    return { pages, latencyMs: res.latencyMs, live: pages.length > 0 };
  } catch {
    return { pages: [], latencyMs: res.latencyMs, live: false, error: "Invalid pages payload" };
  }
}

export async function pingMangaHub(
  source: SourceRow
): Promise<{ status: "online" | "cached" | "degraded" | "offline"; latencyMs: number; note: string }> {
  const res = await queryMangaHubGraphQL<{ latestPopular?: Array<{ id: number }> }>(
    source,
    `{ latestPopular(x:m01){ id } }`
  );
  if (res.data?.latestPopular) {
    return {
      status: "online",
      latencyMs: res.latencyMs,
      note: "Live GraphQL API authenticated",
    };
  }
  if (res.status === 403 || res.status === 200) {
    return {
      status: "cached",
      latencyMs: res.latencyMs,
      note: source.authToken
        ? "Token rejected — falling back to indexed catalog"
        : "Cloudflare / API gate active — serving indexed catalog (add x-mhub-access token for live GraphQL)",
    };
  }
  return {
    status: "cached",
    latencyMs: res.latencyMs,
    note: `Indexed catalog active (${res.error || `HTTP ${res.status}`})`,
  };
}
