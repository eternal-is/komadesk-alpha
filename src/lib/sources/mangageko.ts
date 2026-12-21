import * as cheerio from "cheerio";
import type { SourceRow } from "@/db/schema";
import type {
  NormalizedChapter,
  NormalizedMangaDetail,
  NormalizedMangaSummary,
} from "@/lib/types";
import {
  cleanText,
  extractChapterNumber,
  formatChapterLabel,
  normalizeUrl,
  pickFallbackCover,
  safeFetchText,
} from "./utils";

function extractSlugFromHref(href: string): string {
  const match = href.match(/\/manga\/([^/?#]+)/i);
  return match ? match[1].replace(/\/$/, "") : "";
}

function resolveCover(raw: string | undefined, baseUrl: string, slug: string): string {
  if (!raw || raw.includes("loading.gif") || raw.includes("default-placeholder")) {
    return pickFallbackCover(slug);
  }
  return normalizeUrl(raw, baseUrl) || pickFallbackCover(slug);
}

function parseListItems(html: string, baseUrl: string): NormalizedMangaSummary[] {
  const $ = cheerio.load(html);
  const items: NormalizedMangaSummary[] = [];
  const seen = new Set<string>();

  $("li.novel-item, .novel-list .novel-item, article.novel-item").each((_, el) => {
    const $el = $(el);
    const link = $el.find('a[href*="/manga/"]').first();
    const href = link.attr("href") || "";
    const slug = extractSlugFromHref(href);
    if (!slug || seen.has(slug)) return;
    seen.add(slug);

    const title =
      cleanText($el.find(".novel-title").first().text()) ||
      cleanText(link.attr("title")) ||
      cleanText($el.find("img").first().attr("alt"));
    if (!title) return;

    const imgEl = $el.find("figure img, .cover-wrap img, img.lazy").first();
    const rawCover = imgEl.attr("data-src") || imgEl.attr("src") || "";
    const coverUrl = resolveCover(rawCover, baseUrl, slug);

    const chRaw = cleanText(
      $el.find(".chapter-title").first().text() ||
        $el.find(".novel-stats strong").first().text()
    );
    const chNum = extractChapterNumber(chRaw, 0);
    const latestChapterText =
      chNum > 0
        ? formatChapterLabel(chNum)
        : chRaw.replace(/-eng-li/gi, "").trim() || "Latest";

    const authorRaw = cleanText($el.find("h6").first().text()).replace(/^Author\(S\):\s*/i, "");
    const scoreRaw = cleanText($el.find(".score").first().text());
    const ratingVal = Number.parseFloat(scoreRaw.replace(/[^\d.]/g, ""));
    const rating = Number.isFinite(ratingVal) && ratingVal > 0 && ratingVal <= 5 ? ratingVal : 4.6;

    const updatedText = cleanText($el.find(".novel-stats span").first().text())
      .replace(/^update\s*/i, "")
      .replace(/^Added\s*/i, "")
      .trim();

    const description = cleanText($el.find(".summary").first().text());
    const flagSrc = $el.find('img[src*="-sv.svg"]').attr("src") || "";
    const format = /manhua/i.test(flagSrc)
      ? "Manhua"
      : /manga/i.test(flagSrc)
        ? "Manga"
        : "Manhwa";

    items.push({
      sourceId: "mangageko",
      externalSlug: slug,
      sourceUrl: normalizeUrl(href, baseUrl),
      title,
      coverUrl,
      fallbackCover: pickFallbackCover(slug),
      author: authorRaw || undefined,
      status: "Ongoing",
      format,
      genres: [],
      rating,
      latestChapterText,
      latestChapterNum: chNum,
      description,
      updatedText,
      isLive: true,
    });
  });

  // Prioritize items with parsed chapter numbers first when scraping jumbo feed
  const withCh = items.filter((i) => i.latestChapterNum > 0);
  const withoutCh = items.filter((i) => i.latestChapterNum === 0);
  return withCh.length >= 12 ? [...withCh, ...withoutCh] : items;
}

export async function browseMangaGeko(
  source: SourceRow,
  mode: "popular" | "latest",
  page = 1,
  genre?: string
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const urls: string[] = [];

  if (genre && genre !== "all") {
    urls.push(
      `${base}/browse-comics/?genre_included=${encodeURIComponent(genre)}&results=${page}&minchaps=0`
    );
    urls.push(`${base}/jumbo/manga/?page=${page}`);
  } else if (mode === "popular") {
    urls.push(`${base}/jumbo/manga/?page=${page}&order=popular`);
    urls.push(page > 1 ? `${base}/jumbo/manga/?page=${page}` : `${base}/jumbo/manga/`);
  } else {
    urls.push(page > 1 ? `${base}/jumbo/manga/?page=${page}` : `${base}/jumbo/manga/`);
  }

  let lastLatency = 0;
  let lastError: string | undefined;

  for (const url of urls) {
    const res = await safeFetchText(url, {
      referer: source.refererUrl,
      cookie: source.customCookie,
      timeoutMs: 8500,
    });
    lastLatency = res.latencyMs;
    if (!res.ok) {
      lastError = res.error || `HTTP ${res.status}`;
      continue;
    }
    const items = parseListItems(res.text, base);
    if (items.length > 0) {
      return { items, latencyMs: res.latencyMs, live: true };
    }
  }

  return {
    items: [],
    latencyMs: lastLatency,
    live: false,
    error: lastError || "No listings parsed from MangaGeko",
  };
}

export async function searchMangaGeko(
  source: SourceRow,
  query: string
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const url = `${base}/search/?search=${encodeURIComponent(query.trim())}`;
  const res = await safeFetchText(url, {
    referer: source.refererUrl,
    cookie: source.customCookie,
    timeoutMs: 8500,
  });

  if (!res.ok) {
    return {
      items: [],
      latencyMs: res.latencyMs,
      live: false,
      error: res.error || `HTTP ${res.status}`,
    };
  }

  return {
    items: parseListItems(res.text, base),
    latencyMs: res.latencyMs,
    live: true,
  };
}

export async function getMangaGekoDetail(
  source: SourceRow,
  slug: string
): Promise<{ detail: NormalizedMangaDetail | null; latencyMs: number; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const detailUrl = `${base}/manga/${encodeURIComponent(slug)}/`;
  const chaptersUrl = `${base}/manga/${encodeURIComponent(slug)}/all-chapters/`;

  const [detailRes, chRes] = await Promise.all([
    safeFetchText(detailUrl, {
      referer: source.refererUrl,
      cookie: source.customCookie,
      timeoutMs: 9000,
    }),
    safeFetchText(chaptersUrl, {
      referer: detailUrl,
      cookie: source.customCookie,
      timeoutMs: 9500,
    }),
  ]);

  if (!detailRes.ok) {
    return {
      detail: null,
      latencyMs: detailRes.latencyMs,
      error: detailRes.error || `HTTP ${detailRes.status}`,
    };
  }

  const $ = cheerio.load(detailRes.text);
  const title = cleanText($("h1.novel-title, h1[itemprop='name']").first().text());
  if (!title) {
    return {
      detail: null,
      latencyMs: detailRes.latencyMs,
      error: "Could not locate manga title on MangaGeko",
    };
  }

  const altTitles = cleanText($(".alternative-title").first().text());
  const author =
    cleanText($("[itemprop='author']").first().text()).replace(/,\s*$/, "") ||
    cleanText($(".author a").first().text()).replace(/,\s*$/, "") ||
    "Unknown";

  const coverEl = $(".fixed-img .cover img, .novel-header img.lazy, figure.cover img").first();
  const rawCover = coverEl.attr("data-src") || coverEl.attr("src") || "";
  const coverUrl = resolveCover(rawCover, base, slug);

  const genres: string[] = [];
  $(".categories a").each((_, el) => {
    const g = cleanText($(el).text());
    if (g && !genres.includes(g)) genres.push(g);
  });

  const statusRaw = cleanText($(".header-stats .ongoing, .header-stats .completed, .header-stats strong").text());
  const status = /completed/i.test(statusRaw)
    ? "Completed"
    : /hiatus/i.test(statusRaw)
      ? "Hiatus"
      : "Ongoing";

  const ratingText = cleanText($(".rating-star strong, .score").first().text());
  const ratingParsed = Number.parseFloat(ratingText.replace(/[^\d.]/g, ""));
  const rating =
    Number.isFinite(ratingParsed) && ratingParsed > 0 && ratingParsed <= 5 ? ratingParsed : 4.7;

  let description = cleanText($(".description").first().text());
  const summarySplit = description.split(/The Summary is\s*/i);
  if (summarySplit.length > 1 && summarySplit[1].trim().length > 20) {
    description = summarySplit[1].trim();
  }

  const chapters: NormalizedChapter[] = [];
  const seen = new Set<string>();
  const $ch = chRes.ok ? cheerio.load(chRes.text) : $;

  $ch('ul.chapter-list li a, a[href*="/reader/"]').each((_, el) => {
    const $a = $ch(el);
    const href = $a.attr("href") || "";
    const match = href.match(/\/reader\/[^/]+\/([^/?#]+)/i);
    if (!match) return;
    const externalId = match[1].replace(/\/$/, "");
    if (!externalId || seen.has(externalId)) return;
    seen.add(externalId);

    const rawTitle = cleanText($a.find(".chapter-title").text()) || externalId;
    const cleaned = rawTitle.replace(/-eng-li/gi, "").replace(/-raw/gi, "").trim();
    const num = extractChapterNumber(cleaned || externalId, 0);
    const publishedText = cleanText($a.find("time.chapter-update, time").text());

    chapters.push({
      externalId,
      sourceUrl: normalizeUrl(href, base),
      chapterNumber: num,
      chapterLabel: num > 0 ? formatChapterLabel(num) : cleaned,
      title: num > 0 ? `Chapter ${num}` : cleaned,
      scanlator: "MangaGeko",
      publishedText,
      pageCount: 0,
    });
  });

  chapters.sort((a, b) => b.chapterNumber - a.chapterNumber);
  const latest = chapters[0];

  const format = genres.some((g) => /manhua/i.test(g))
    ? "Manhua"
    : genres.some((g) => /manga/i.test(g))
      ? "Manga"
      : "Manhwa";

  return {
    detail: {
      sourceId: "mangageko",
      externalSlug: slug,
      sourceUrl: detailUrl,
      title,
      altTitles,
      author,
      artist: "",
      description: description || "Live series synced from MangaGeko.",
      coverUrl,
      fallbackCover: pickFallbackCover(slug),
      status,
      format,
      genres: genres.slice(0, 12),
      rating,
      year: null,
      latestChapterText: latest ? latest.chapterLabel : "—",
      latestChapterNum: latest ? latest.chapterNumber : 0,
      chapters,
      isLive: true,
      liveFetchMode: "live",
    },
    latencyMs: Math.max(detailRes.latencyMs, chRes.latencyMs),
  };
}

export async function getMangaGekoPages(
  source: SourceRow,
  chapterId: string
): Promise<{ pages: string[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const url = `${base}/reader/en/${encodeURIComponent(chapterId)}/`;
  const res = await safeFetchText(url, {
    referer: source.refererUrl,
    cookie: source.customCookie,
    timeoutMs: 9500,
  });

  if (!res.ok) {
    return {
      pages: [],
      latencyMs: res.latencyMs,
      live: false,
      error: res.error || `HTTP ${res.status}`,
    };
  }

  const $ = cheerio.load(res.text);
  const pages: string[] = [];
  const seen = new Set<string>();

  $("#chapter-reader img.mgr-page, #chapter-reader img, section.page-in img").each((_, el) => {
    const $img = $(el);
    const raw = $img.attr("src") || $img.attr("data-src") || "";
    const resolved = normalizeUrl(raw, base);
    if (!resolved) return;
    const lower = resolved.toLowerCase();
    // Skip placeholders, icons, and discord/promo banners
    if (
      lower.includes("loading.gif") ||
      lower.includes("placeholder") ||
      lower.includes("credits-mgeko") ||
      lower.includes("/static/") ||
      lower.endsWith(".svg")
    ) {
      return;
    }
    if (!seen.has(resolved)) {
      seen.add(resolved);
      pages.push(resolved);
    }
  });

  return {
    pages,
    latencyMs: res.latencyMs,
    live: pages.length > 0,
    error: pages.length === 0 ? "No chapter images parsed on MangaGeko reader page" : undefined,
  };
}

export async function pingMangaGeko(
  source: SourceRow
): Promise<{ status: "online" | "degraded" | "offline"; latencyMs: number; note: string }> {
  const res = await safeFetchText(`${source.baseUrl.replace(/\/$/, "")}/jumbo/manga/`, {
    referer: source.refererUrl,
    cookie: source.customCookie,
    timeoutMs: 6500,
  });
  if (res.ok) {
    return { status: "online", latencyMs: res.latencyMs, note: `HTTP ${res.status} — Live HTML ready` };
  }
  if (res.status === 403 || res.status === 503) {
    return {
      status: "degraded",
      latencyMs: res.latencyMs,
      note: `HTTP ${res.status} — Challenge active`,
    };
  }
  return {
    status: "offline",
    latencyMs: res.latencyMs,
    note: res.error || `HTTP ${res.status}`,
  };
}
