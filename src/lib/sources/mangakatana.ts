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

function parseListItems(html: string, baseUrl: string): NormalizedMangaSummary[] {
  const $ = cheerio.load(html);
  const items: NormalizedMangaSummary[] = [];
  const seen = new Set<string>();

  const parseElement = (el: Parameters<typeof $>[0]) => {
    const $el = $(el);
    const titleLink =
      $el.find("h3.title a").first().length > 0
        ? $el.find("h3.title a").first()
        : $el.find(".title a").first();
    const href = titleLink.attr("href") || $el.find(".wrap_img a").first().attr("href") || "";
    const slug = extractSlugFromHref(href);
    if (!slug || seen.has(slug)) return;
    // Skip JS template strings embedded in inline scripts if any
    if (slug.includes("'") || slug.includes("+")) return;

    const title = cleanText(titleLink.text()) || cleanText($el.find("img").first().attr("alt"));
    if (!title || title === "[Cover]" || title.includes("'+title+'")) return;

    seen.add(slug);

    const imgEl = $el.find(".wrap_img img").first();
    const rawCover =
      imgEl.attr("data-src") ||
      imgEl.attr("src") ||
      $el.find(".wrap_img source").first().attr("srcset") ||
      "";
    const coverUrl = normalizeUrl(rawCover.split(/\s+/)[0], baseUrl) || pickFallbackCover(slug);

    const statusText = cleanText($el.find(".status").first().text());
    const status = /complete/i.test(statusText)
      ? "Completed"
      : /hiatus/i.test(statusText)
        ? "Hiatus"
        : "Ongoing";

    const genres: string[] = [];
    $el.find(".genres a").each((_, g) => {
      const gt = cleanText($(g).text());
      if (gt) genres.push(gt);
    });

    const latestSpan = cleanText($el.find("h3.title span").first().text());
    const latestChapLink = cleanText($el.find(".chapters .chapter a").first().text());
    const rawLatest = latestChapLink || latestSpan || cleanText($el.find(".chapter a").first().text());
    const latestNum = extractChapterNumber(rawLatest, 0);
    const latestChapterText =
      latestNum > 0 ? formatChapterLabel(latestNum) : rawLatest.replace(/^-\s*Update\s*/i, "") || "Latest";

    const updatedText = cleanText(
      $el.find(".chapters .update_time").first().text() || $el.find(".date").first().text()
    );
    const description = cleanText($el.find(".summary").first().text());

    const format = genres.some((g) => /manhwa|webtoon/i.test(g))
      ? "Manhwa"
      : genres.some((g) => /manhua/i.test(g))
        ? "Manhua"
        : "Manga";

    items.push({
      sourceId: "mangakatana",
      externalSlug: slug,
      sourceUrl: normalizeUrl(href, baseUrl),
      title,
      coverUrl,
      fallbackCover: pickFallbackCover(slug),
      status,
      format,
      genres: genres.slice(0, 6),
      rating: 4.7,
      latestChapterText,
      latestChapterNum: latestNum,
      description,
      updatedText,
      isLive: true,
    });
  };

  $("#book_list > .item").each((_, el) => parseElement(el));
  if (items.length === 0) {
    $(".item").each((_, el) => parseElement(el));
  }

  return items;
}

function parseDetailHtml(
  html: string,
  slug: string,
  baseUrl: string
): NormalizedMangaDetail | null {
  const $ = cheerio.load(html);
  const title = cleanText($("h1.heading").first().text());
  if (!title) return null;

  const altTitles = cleanText($(".alt_name").first().text());
  const authors: string[] = [];
  $(".authors a, .author").each((_, el) => {
    const t = cleanText($(el).text());
    if (t && !authors.includes(t)) authors.push(t);
  });

  // MangaKatana detail metadata lives in labelled `li.d-row-small` rows.
  // IMPORTANT: an unscoped `.genres a` selector also matches the site-wide
  // genre navigation menu (4 koma, Adult, Artbook, Doujinshi, Ecchi, ...),
  // so genres MUST be read from the row labelled "Genres:".
  const metaValueFor = (labelPattern: RegExp): string => {
    let out = "";
    $(".meta li.d-row-small, li.d-row-small").each((_, li) => {
      if (out) return;
      const label = cleanText($(li).find(".d-cell-small.label").text());
      if (labelPattern.test(label)) {
        out = cleanText($(li).find(".d-cell-small.value").text());
      }
    });
    return out;
  };

  const genres: string[] = [];
  const genreRow = $(".meta li.d-row-small, li.d-row-small").filter((_, li) =>
    /genre/i.test(cleanText($(li).find(".d-cell-small.label").text()))
  );
  const genreLinks =
    genreRow.length > 0
      ? genreRow.find(".d-cell-small.value a")
      : $(".meta .genres a");
  genreLinks.each((_, el) => {
    const t = cleanText($(el).text());
    if (t && !genres.includes(t)) genres.push(t);
  });

  const statusRaw = metaValueFor(/^status/i) || cleanText($(".meta .status, .value.status").first().text());
  const status = /complete/i.test(statusRaw)
    ? "Completed"
    : /hiatus/i.test(statusRaw)
      ? "Hiatus"
      : "Ongoing";

  // "Update at: 1 day ago" — feeds the Featured "Trending Today" recency signal
  const updatedText = metaValueFor(/^update at/i);
  const latestChapterRaw = metaValueFor(/^latest chapter/i);

  const coverEl = $(".cover img, #single_book .media img").first();
  const rawCover = coverEl.attr("data-src") || coverEl.attr("src") || "";
  const coverUrl = normalizeUrl(rawCover, baseUrl) || pickFallbackCover(slug);

  const description = cleanText($(".summary p").text() || $(".summary").text())
    .replace(/^Description\s*/i, "")
    .trim();

  const chapters: NormalizedChapter[] = [];
  const seenCh = new Set<string>();

  $(".chapters table tbody tr, .chapters tr").each((_, tr) => {
    const $tr = $(tr);
    const link = $tr.find(".chapter a").first();
    const href = link.attr("href") || "";
    if (!href) return;

    const fullUrl = normalizeUrl(href, baseUrl);
    const parts = fullUrl.split("/").filter(Boolean);
    const externalId = parts[parts.length - 1] || "";
    if (!externalId || seenCh.has(externalId)) return;
    seenCh.add(externalId);

    const fullLabel = cleanText(link.text());
    const num = extractChapterNumber(fullLabel || externalId, 0);
    const titleMatch = fullLabel.match(/[:\-–]\s*(.+)$/);
    const chTitle = titleMatch ? cleanText(titleMatch[1]) : fullLabel;
    const publishedText = cleanText($tr.find(".update_time").first().text());

    chapters.push({
      externalId,
      sourceUrl: fullUrl,
      chapterNumber: num,
      chapterLabel: num > 0 ? formatChapterLabel(num) : fullLabel || externalId,
      title: chTitle || fullLabel,
      scanlator: "MangaKatana",
      publishedText,
      pageCount: 0,
    });
  });

  chapters.sort((a, b) => b.chapterNumber - a.chapterNumber);
  const latest = chapters[0];
  const latestChapterText = latest
    ? latest.chapterLabel
    : cleanText(latestChapterRaw.replace(/^latest chapter\(s\):/i, "")) || "—";

  const format = genres.some((g) => /manhwa|webtoon/i.test(g))
    ? "Manhwa"
    : genres.some((g) => /manhua/i.test(g))
      ? "Manhua"
      : "Manga";

  return {
    sourceId: "mangakatana",
    externalSlug: slug,
    sourceUrl: `${baseUrl.replace(/\/$/, "")}/manga/${slug}`,
    title,
    altTitles,
    author: authors.join(", ") || "Unknown",
    artist: authors[1] || authors[0] || "",
    description: description || "Live manga synced from MangaKatana.",
    coverUrl,
    fallbackCover: pickFallbackCover(slug),
    status,
    format,
    genres: genres.slice(0, 12),
    rating: 4.75,
    year: null,
    latestChapterText,
    latestChapterNum: latest ? latest.chapterNumber : 0,
    updatedText,
    chapters,
    isLive: true,
    liveFetchMode: "live",
  };
}

export async function browseMangaKatana(
  source: SourceRow,
  mode: "popular" | "latest",
  page = 1,
  genre?: string
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  let url = "";
  if (genre && genre !== "all") {
    const slugGenre = genre.toLowerCase().replace(/\s+/g, "-");
    url = page > 1 ? `${base}/genre/${slugGenre}/page/${page}` : `${base}/genre/${slugGenre}`;
  } else if (mode === "popular") {
    url =
      page > 1
        ? `${base}/manga/page/${page}?filter=1&order=numc`
        : `${base}/manga?filter=1&order=numc`;
  } else {
    url = page > 1 ? `${base}/latest/page/${page}` : `${base}/latest`;
  }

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

  let items = parseListItems(res.text, base);

  // Fallback to /manga if /latest or genre filter returned empty
  if (items.length === 0 && mode === "popular" && page === 1 && !genre) {
    const res2 = await safeFetchText(`${base}/manga`, {
      referer: source.refererUrl,
      cookie: source.customCookie,
      timeoutMs: 8500,
    });
    if (res2.ok) {
      items = parseListItems(res2.text, base);
    }
  }

  return {
    items,
    latencyMs: res.latencyMs,
    live: true,
  };
}

export async function searchMangaKatana(
  source: SourceRow,
  query: string,
  page = 1
): Promise<{ items: NormalizedMangaSummary[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const q = encodeURIComponent(query.trim());
  const url =
    page > 1
      ? `${base}/page/${page}?search=${q}&search_by=book_name`
      : `${base}/?search=${q}&search_by=book_name`;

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

  // MangaKatana redirects straight to /manga/<slug> when there is 1 exact match
  if (/\/manga\/[^/?#]+$/i.test(res.finalUrl)) {
    const slug = extractSlugFromHref(res.finalUrl);
    const detail = parseDetailHtml(res.text, slug, base);
    if (detail) {
      return {
        items: [detail],
        latencyMs: res.latencyMs,
        live: true,
      };
    }
  }

  return {
    items: parseListItems(res.text, base),
    latencyMs: res.latencyMs,
    live: true,
  };
}

export async function getMangaKatanaDetail(
  source: SourceRow,
  slug: string
): Promise<{ detail: NormalizedMangaDetail | null; latencyMs: number; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const url = `${base}/manga/${encodeURIComponent(slug)}`;
  const res = await safeFetchText(url, {
    referer: source.refererUrl,
    cookie: source.customCookie,
    timeoutMs: 9000,
  });

  if (!res.ok) {
    return {
      detail: null,
      latencyMs: res.latencyMs,
      error: res.error || `HTTP ${res.status}`,
    };
  }

  const detail = parseDetailHtml(res.text, slug, base);
  return {
    detail,
    latencyMs: res.latencyMs,
    error: detail ? undefined : "Could not parse MangaKatana detail page",
  };
}

export async function getMangaKatanaPages(
  source: SourceRow,
  slug: string,
  chapterId: string
): Promise<{ pages: string[]; latencyMs: number; live: boolean; error?: string }> {
  const base = source.baseUrl.replace(/\/$/, "");
  const url = `${base}/manga/${encodeURIComponent(slug)}/${encodeURIComponent(chapterId)}`;
  const res = await safeFetchText(url, {
    referer: `${base}/manga/${encodeURIComponent(slug)}`,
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

  const html = res.text;
  const extractJsArray = (varName: string): string[] => {
    const regex = new RegExp(`var\\s+${varName}\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*;`, "i");
    const m = html.match(regex);
    if (!m) return [];
    const urls: string[] = [];
    const strRegex = /['"](https?:\/\/[^'"]+)['"]/g;
    let sm: RegExpExecArray | null;
    while ((sm = strRegex.exec(m[1])) !== null) {
      if (sm[1] && !urls.includes(sm[1])) {
        urls.push(sm[1]);
      }
    }
    return urls;
  };

  // Prefer primary tokenized array (thzq), fall back to ytaw / htnc / btps / any token image list
  let pages: string[] = [];
  for (const name of ["thzq", "ytaw", "htnc", "btps", "data_src"]) {
    const candidate = extractJsArray(name);
    if (candidate.length > pages.length) {
      pages = candidate;
    }
  }

  if (pages.length === 0) {
    const tokenMatches = html.match(/https?:\/\/i\d+\.mangakatana\.com\/token\/[^'"\s)]+/g) ?? [];
    pages = Array.from(new Set(tokenMatches));
  }

  return {
    pages,
    latencyMs: res.latencyMs,
    live: pages.length > 0,
    error: pages.length === 0 ? "No chapter images found in MangaKatana script" : undefined,
  };
}

export async function pingMangaKatana(
  source: SourceRow
): Promise<{ status: "online" | "degraded" | "offline"; latencyMs: number; note: string }> {
  const res = await safeFetchText(source.baseUrl, {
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
      note: `HTTP ${res.status} — Rate-limited or challenge active`,
    };
  }
  return {
    status: "offline",
    latencyMs: res.latencyMs,
    note: res.error || `HTTP ${res.status}`,
  };
}
