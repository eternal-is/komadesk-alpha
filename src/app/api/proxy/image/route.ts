import { NextRequest } from "next/server";
import {
  DESKTOP_USER_AGENT,
  detectImageMime,
  isAllowedProxyUrl,
} from "@/lib/sources/utils";
import { isValidSourceId, SOURCE_META, type SourceId } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawUrl = searchParams.get("url") || "";
  const sourceParam = searchParams.get("source") || "mangakatana";
  const sourceId: SourceId = isValidSourceId(sourceParam) ? sourceParam : "mangakatana";

  if (!rawUrl) {
    return new Response("Missing url parameter", { status: 400 });
  }

  // Only allow safe allowlisted remote image hosts (blocks SSRF to localhost/internal IPs)
  const check = isAllowedProxyUrl(rawUrl);
  if (!check.valid || !check.parsed) {
    return new Response("Image host not allowed by proxy policy", { status: 403 });
  }

  const referer = SOURCE_META[sourceId].refererUrl;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const upstream = await fetch(check.parsed.toString(), {
      method: "GET",
      headers: {
        "User-Agent": DESKTOP_USER_AGENT,
        Referer: referer,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return new Response(`Upstream image error: ${upstream.status}`, {
        status: upstream.status === 404 ? 404 : 502,
      });
    }

    const arrayBuf = await upstream.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    if (bytes.byteLength === 0) {
      return new Response("Empty image payload", { status: 502 });
    }
    // Cap individual image size at 20MB to protect memory
    if (bytes.byteLength > 20 * 1024 * 1024) {
      return new Response("Image exceeds 20MB proxy limit", { status: 413 });
    }

    const contentType = detectImageMime(
      bytes,
      rawUrl,
      upstream.headers.get("content-type")
    );

    // Reject HTML challenge responses disguised as 200
    const headerType = upstream.headers.get("content-type") || "";
    if (headerType.includes("text/html") && bytes[0] === 0x3c) {
      return new Response("Upstream returned HTML instead of image", { status: 502 });
    }

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
        "X-Proxy-Source": sourceId,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Proxy fetch failed";
    return new Response(msg, { status: 504 });
  } finally {
    clearTimeout(timeout);
  }
}
