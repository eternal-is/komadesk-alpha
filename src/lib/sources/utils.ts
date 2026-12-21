export const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface FetchOptions {
  referer?: string;
  origin?: string;
  cookie?: string | null;
  headers?: Record<string, string>;
  timeoutMs?: number;
  method?: "GET" | "POST";
  body?: string;
}

export interface FetchResult {
  ok: boolean;
  status: number;
  finalUrl: string;
  text: string;
  latencyMs: number;
  error?: string;
}

export async function safeFetchText(
  url: string,
  options: FetchOptions = {}
): Promise<FetchResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 9000);

  try {
    const headers: Record<string, string> = {
      "User-Agent": DESKTOP_USER_AGENT,
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "Cache-Control": "no-cache",
      ...options.headers,
    };
    if (options.referer) headers["Referer"] = options.referer;
    if (options.origin) headers["Origin"] = options.origin;
    if (options.cookie) headers["Cookie"] = options.cookie;

    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body,
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await response.text();
    const latencyMs = Date.now() - start;

    return {
      ok: response.ok,
      status: response.status,
      finalUrl: response.url || url,
      text,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const message = err instanceof Error ? err.message : "Network request failed";
    return {
      ok: false,
      status: 0,
      finalUrl: url,
      text: "",
      latencyMs,
      error: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function extractChapterNumber(label: string, fallback = 0): number {
  const cleaned = label
    .replace(/-eng-li/gi, "")
    .replace(/eng-li/gi, "")
    .replace(/,/g, ".");
  // Prefer explicit chapter / ch / c pattern
  const explicit = cleaned.match(/(?:chapter|ch\.?|ep\.?|episode|\bc)[\s._-]*(\d+(?:\.\d+)?)/i);
  if (explicit) {
    const n = Number.parseFloat(explicit[1]);
    if (Number.isFinite(n)) return n;
  }
  const anyNum = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (anyNum) {
    const n = Number.parseFloat(anyNum[1]);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

export function normalizeUrl(raw: string | undefined | null, baseUrl: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("data:")) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  try {
    return new URL(trimmed, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
  } catch {
    return trimmed;
  }
}

export function cleanText(input: string | undefined | null): string {
  return (input ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatChapterLabel(num: number, raw?: string): string {
  if (Number.isFinite(num) && num > 0) {
    const str = Number.isInteger(num) ? String(num) : String(num);
    return `Ch. ${str}`;
  }
  return cleanText(raw) || "Ch. 0";
}

export function pickFallbackCover(seed: string): string {
  const covers = [
    "/images/cover-kurogane.png",
    "/images/cover-abyss.png",
    "/images/cover-vermilion.png",
    "/images/cover-starlight.png",
    "/images/cover-ashen.png",
    "/images/cover-lotus.png",
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return covers[hash % covers.length];
}

/**
 * Detect actual image MIME type from magic bytes (crucial for MangaKatana CDN
 * which serves JPEGs with Content-Type: application/octet-stream).
 */
export function detectImageMime(buffer: Uint8Array, url: string, headerType?: string | null): string {
  if (buffer.length >= 4) {
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    // PNG: 89 50 4E 47
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return "image/png";
    }
    // GIF: 47 49 46 38
    if (
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38
    ) {
      return "image/gif";
    }
    // WEBP: RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    ) {
      return "image/webp";
    }
    // AVIF: ....ftypavif
    if (
      buffer.length >= 12 &&
      buffer[4] === 0x66 &&
      buffer[5] === 0x74 &&
      buffer[6] === 0x79 &&
      buffer[7] === 0x70
    ) {
      return "image/avif";
    }
  }

  if (headerType && headerType.startsWith("image/")) {
    return headerType.split(";")[0].trim();
  }

  const lower = url.toLowerCase();
  if (lower.includes(".webp")) return "image/webp";
  if (lower.includes(".png")) return "image/png";
  if (lower.includes(".gif")) return "image/gif";
  if (lower.includes(".avif")) return "image/avif";
  return "image/jpeg";
}

/**
 * SSRF protection: only allow image proxying from known manga source & CDN domains
 * (and reject private/loopback IP literals).
 */
const ALLOWED_HOST_SUFFIXES = [
  "mangakatana.com",
  "mgeko.cc",
  "mgeko.com",
  "mangageko.com",
  "imgsrv4.com",
  "imgsrv5.com",
  "imgsrv6.com",
  "imgsrv3.com",
  "imgsrv2.com",
  "imgsrv1.com",
  "imgsrv.com",
  "mgeko.cdn",
  "mangahub.io",
  "mghcdn.com",
  "mghubcdn.com",
  "wp.com",
  "imgur.com",
  "blogspot.com",
  "googleusercontent.com",
  "kakaocdn.net",
  "cdnfile.info",
  "mkklcdnv6temp.com",
  "mangadex.org",
  "mangadex.network",
  "b-cdn.net",
  "cdn-imgs.com",
  "imgchest.com",
];

export function isAllowedProxyUrl(rawUrl: string): { valid: boolean; parsed?: URL } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false };
    }
    const host = parsed.hostname.toLowerCase();
    // Block localhost & IP literals
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes(":")
    ) {
      return { valid: false };
    }
    const allowed = ALLOWED_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
    // Also permit generic manga CDN subdomains like imgsrv*.com / i*.mangakatana.*
    const genericMangaCdn = /^imgsrv\d*\.[a-z0-9-]+$/i.test(host) || /mgeko|mangakatana|mghcdn|mghub/i.test(host);
    if (!allowed && !genericMangaCdn) {
      return { valid: false };
    }
    return { valid: true, parsed };
  } catch {
    return { valid: false };
  }
}
