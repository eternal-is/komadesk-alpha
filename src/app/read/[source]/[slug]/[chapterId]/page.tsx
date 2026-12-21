"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  RotateCw,
  Columns2,
  RectangleVertical,
  ScrollText,
  Keyboard,
  X,
  AlertTriangle,
  Sun,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import {
  DEFAULT_READER_SETTINGS,
  isValidSourceId,
  type FitMode,
  type NormalizedChapter,
  type NormalizedMangaSummary,
  type ReaderSettingsDTO,
  type ReadingDirection,
  type ReadingMode,
  type SourceId,
} from "@/lib/types";
import { SourceBadge } from "@/components/SourceBadge";
import { useToast } from "@/components/ToastProvider";

interface ProxiedPage {
  index: number;
  rawUrl: string;
  url: string;
}

interface ChapterPayload {
  pages: ProxiedPage[];
  mode: "live" | "cached" | "fallback";
  chapter: NormalizedChapter | null;
  prevChapter: NormalizedChapter | null;
  nextChapter: NormalizedChapter | null;
  allChapters: NormalizedChapter[];
  manga: NormalizedMangaSummary | null;
  savedPageIndex: number;
  settings: ReaderSettingsDTO;
  note?: string;
}

interface PageImageProps {
  page: ProxiedPage;
  fitMode: FitMode;
  readingMode: ReadingMode;
  zoomPercent: number;
  maxWidthPx: number;
  onDimensions?: (index: number, w: number, h: number) => void;
  priority?: boolean;
}

function ReaderPageImage({
  page,
  fitMode,
  readingMode,
  zoomPercent,
  maxWidthPx,
  onDimensions,
  priority = false,
}: PageImageProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const srcWithRetry =
    retryCount === 0
      ? page.url
      : `${page.url}${page.url.includes("?") ? "&" : "?"}retry=${retryCount}`;

  // loaded & failed states reset directly in the retry handler below

  const computeStyle = (): React.CSSProperties => {
    const scale = zoomPercent / 100;
    if (readingMode === "long_strip") {
      if (fitMode === "fit_width") {
        return {
          width: `min(100vw, ${Math.round(maxWidthPx * scale)}px)`,
          maxWidth: "100%",
          height: "auto",
        };
      }
      if (fitMode === "fit_height") {
        return {
          height: `${Math.round(92 * scale)}vh`,
          width: "auto",
          maxWidth: "100%",
        };
      }
      return {
        width: scale === 1 ? "auto" : `${Math.round(maxWidthPx * scale)}px`,
        maxWidth: "100%",
        height: "auto",
      };
    }

    if (readingMode === "double_page") {
      if (fitMode === "fit_height") {
        return {
          maxHeight: `${Math.round(94 * scale)}vh`,
          width: "auto",
          maxWidth: "100%",
        };
      }
      return {
        maxHeight: fitMode === "original" ? "none" : `${Math.round(94 * scale)}vh`,
        width: "100%",
        height: "auto",
        objectFit: "contain",
      };
    }

    // single_page
    if (fitMode === "fit_height") {
      return {
        maxHeight: `${Math.round(95 * scale)}vh`,
        width: "auto",
        maxWidth: "98vw",
      };
    }
    if (fitMode === "fit_width") {
      return {
        width: `min(96vw, ${Math.round(maxWidthPx * scale)}px)`,
        height: "auto",
      };
    }
    return {
      width: "auto",
      maxWidth: "none",
      height: "auto",
    };
  };

  if (failed) {
    return (
      <div className="flex min-h-[380px] w-full max-w-xl flex-col items-center justify-center gap-3 rounded-xl border border-[#252A34] bg-[#111419] p-8 text-center">
        <AlertTriangle className="h-7 w-7 text-amber-400" />
        <div>
          <p className="text-sm font-medium text-slate-200">
            Page {page.index + 1} failed to load
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Upstream image CDN timed out or blocked the request.
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setFailed(false);
            setLoaded(false);
            setRetryCount((c) => c + 1);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5722] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#FF6E40]"
        >
          <RotateCw className="h-3.5 w-3.5" />
          Retry Page {page.index + 1}
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center select-none">
      {!loaded && (
        <div
          className="flex items-center justify-center skeleton-shimmer rounded-md border border-[#1B1F27]"
          style={{
            width: readingMode === "double_page" ? "42vw" : `min(92vw, ${maxWidthPx}px)`,
            height: readingMode === "long_strip" ? "760px" : "82vh",
          }}
        >
          <div className="flex flex-col items-center gap-2 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#FF5722]" />
            <span className="font-mono text-[11px]">Page {page.index + 1}</span>
          </div>
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={srcWithRetry}
        alt={`Page ${page.index + 1}`}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        style={computeStyle()}
        onLoad={(e) => {
          setLoaded(true);
          const img = e.currentTarget;
          if (img.naturalWidth && img.naturalHeight) {
            onDimensions?.(page.index, img.naturalWidth, img.naturalHeight);
          }
        }}
        onError={() => {
          setFailed(true);
          setLoaded(true);
        }}
        className={`block transition-opacity duration-200 ${
          loaded ? "opacity-100" : "opacity-0 absolute inset-0 pointer-events-none"
        }`}
      />
    </div>
  );
}

const KEYBOARD_GUIDE = [
  { keys: "← / →  or  A / D", desc: "Previous / Next page (honors RTL / LTR)" },
  { keys: "Space / Shift+Space", desc: "Smooth scroll down / up (or page turn)" },
  { keys: "[  /  ]", desc: "Previous / Next chapter" },
  { keys: "M", desc: "Cycle reading mode (Long Strip / Single / Spread)" },
  { keys: "R", desc: "Toggle reading direction (RTL ↔ LTR)" },
  { keys: "V", desc: "Cycle fit mode (Width / Height / Original)" },
  { keys: "H  or  Center Click", desc: "Show / Hide floating HUD controls" },
  { keys: "O", desc: "Open Reader Settings drawer" },
  { keys: "F", desc: "Toggle Fullscreen cinema mode" },
  { keys: "?", desc: "Open / close this shortcut guide" },
  { keys: "Esc", desc: "Close panel or return to series detail" },
];

export default function CinemaReaderPage() {
  const params = useParams<{ source: string; slug: string; chapterId: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const rawSource = params?.source || "";
  const sourceId: SourceId =
    rawSource === "mangakakatana"
      ? "mangakatana"
      : isValidSourceId(rawSource)
        ? rawSource
        : "mangakatana";
  const slug = decodeURIComponent(params?.slug || "");
  const chapterId = decodeURIComponent(params?.chapterId || "");

  const [data, setData] = useState<ChapterPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<ReaderSettingsDTO>(DEFAULT_READER_SETTINGS);
  const [currentPage, setCurrentPage] = useState(0);
  const [scrollRatio, setScrollRatio] = useState(0);

  const [hudVisible, setHudVisible] = useState(true);
  const [hudPinned, setHudPinned] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [widePages, setWidePages] = useState<Record<number, boolean>>({});
  const [progressSavedAt, setProgressSavedAt] = useState<string | null>(null);

  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef<string>("");
  const restoredScrollRef = useRef<boolean>(false);

  const detailHref = `/manga/${sourceId}/${encodeURIComponent(slug)}`;

  const loadChapter = useCallback(
    async (force = false) => {
      if (!slug || !chapterId) return;
      setLoading(true);
      setError(null);
      restoredScrollRef.current = false;
      setWidePages({});
      try {
        const res = await fetch(
          `/api/manga/${sourceId}/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}${force ? "?refresh=1" : ""}`
        );
        if (!res.ok) {
          const e = await res.json().catch(() => ({}));
          setError(e.error || "Could not fetch chapter pages.");
          setData(null);
          return;
        }
        const payload = (await res.json()) as ChapterPayload;
        setData(payload);
        if (payload.settings) {
          setSettings(payload.settings);
        }
        const startIdx = Math.min(
          Math.max(0, payload.savedPageIndex || 0),
          Math.max(0, payload.pages.length - 1)
        );
        setCurrentPage(startIdx);
      } catch {
        setError("Network error while loading chapter.");
      } finally {
        setLoading(false);
      }
    },
    [sourceId, slug, chapterId]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadChapter(false);
    }, 0);
    return () => clearTimeout(t);
  }, [loadChapter]);

  // Persist reader setting update to PostgreSQL
  const updateSetting = useCallback(
    <K extends keyof ReaderSettingsDTO>(key: K, value: ReaderSettingsDTO[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      }).catch(() => {});
    },
    []
  );

  // Restore saved vertical page scroll in Long Strip mode once pages mount
  useEffect(() => {
    if (
      !loading &&
      data &&
      settings.readingMode === "long_strip" &&
      !restoredScrollRef.current &&
      data.savedPageIndex > 0
    ) {
      restoredScrollRef.current = true;
      setTimeout(() => {
        const el = pageRefs.current[data.savedPageIndex];
        if (el) {
          el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
        }
      }, 150);
    }
  }, [loading, data, settings.readingMode]);

  // Background preload upcoming N pages
  useEffect(() => {
    if (!data || data.pages.length === 0) return;
    const ahead = settings.preloadCount || 4;
    for (let i = 1; i <= ahead; i++) {
      const target = data.pages[currentPage + i];
      if (target) {
        const img = new window.Image();
        img.src = target.url;
      }
    }
  }, [data, currentPage, settings.preloadCount]);

  // Debounced progress persistence to PostgreSQL
  useEffect(() => {
    if (!data || data.pages.length === 0 || !data.chapter) return;
    const total = data.pages.length;
    const key = `${sourceId}:${slug}:${chapterId}:${currentPage}:${total}`;
    if (lastSavedRef.current === key) return;

    const timer = setTimeout(() => {
      lastSavedRef.current = key;
      const ratio = total > 1 ? currentPage / (total - 1) : 1;
      fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId,
          externalSlug: slug,
          chapterExternalId: chapterId,
          chapterLabel: data.chapter?.chapterLabel,
          chapterTitle: data.chapter?.title,
          pageIndex: currentPage,
          totalPages: total,
          scrollRatio: settings.readingMode === "long_strip" ? Math.max(scrollRatio, ratio) : ratio,
          completed: currentPage >= total - 1,
        }),
      })
        .then((r) => {
          if (r.ok) {
            setProgressSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
          }
        })
        .catch(() => {});
    }, 650);

    return () => clearTimeout(timer);
  }, [data, sourceId, slug, chapterId, currentPage, scrollRatio, settings.readingMode]);

  // Build double-page spreads cleanly (respecting wide double-page illustrations + cover offset!)
  const spreads = useMemo(() => {
    if (!data) return [] as ProxiedPage[][];
    const pages = data.pages;
    if (pages.length === 0) return [];
    const out: ProxiedPage[][] = [];
    let i = 0;
    if (settings.doublePageOffset && pages.length > 0) {
      out.push([pages[0]]);
      i = 1;
    }
    while (i < pages.length) {
      const first = pages[i];
      const second = pages[i + 1];
      if (!second || widePages[first.index] || widePages[second.index]) {
        out.push([first]);
        i += 1;
      } else {
        out.push([first, second]);
        i += 2;
      }
    }
    return out;
  }, [data, settings.doublePageOffset, widePages]);

  const activeSpreadIdx = useMemo(() => {
    if (spreads.length === 0) return 0;
    const found = spreads.findIndex((sp) => sp.some((p) => p.index === currentPage));
    return found >= 0 ? found : 0;
  }, [spreads, currentPage]);

  // Track visible page on scroll in Long Strip mode
  useEffect(() => {
    if (!data || settings.readingMode !== "long_strip") return;
    const handleScroll = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      setScrollRatio(ratio);

      const viewportCenter = window.innerHeight * 0.4;
      let closestIdx = 0;
      let minDist = Infinity;
      pageRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - viewportCenter);
        if (rect.top <= viewportCenter && rect.bottom >= viewportCenter) {
          closestIdx = idx;
          minDist = -1;
        } else if (minDist !== -1 && dist < minDist) {
          minDist = dist;
          closestIdx = idx;
        }
      });
      setCurrentPage(closestIdx);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [data, settings.readingMode]);

  // Auto-hide HUD on inactivity
  const bumpHud = useCallback(() => {
    setHudVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (settings.autoHideHud && !hudPinned && !drawerOpen && !helpOpen) {
      hideTimerRef.current = setTimeout(() => {
        setHudVisible(false);
      }, 2800);
    }
  }, [settings.autoHideHud, hudPinned, drawerOpen, helpOpen]);

  useEffect(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (settings.autoHideHud && !hudPinned && !drawerOpen && !helpOpen) {
      hideTimerRef.current = setTimeout(() => {
        setHudVisible(false);
      }, 2800);
    }
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [settings.autoHideHud, hudPinned, drawerOpen, helpOpen]);

  const goToChapter = useCallback(
    (ch: NormalizedChapter | null) => {
      if (!ch) return;
      router.push(
        `/read/${sourceId}/${encodeURIComponent(slug)}/${encodeURIComponent(ch.externalId)}`
      );
    },
    [router, sourceId, slug]
  );

  const jumpToPage = useCallback(
    (idx: number) => {
      if (!data || data.pages.length === 0) return;
      const clamped = Math.min(Math.max(0, idx), data.pages.length - 1);
      setCurrentPage(clamped);
      if (settings.readingMode === "long_strip") {
        const el = pageRefs.current[clamped];
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }
    },
    [data, settings.readingMode]
  );

  const stepPage = useCallback(
    (delta: 1 | -1) => {
      if (!data || data.pages.length === 0) return;
      if (settings.readingMode === "double_page") {
        const nextSp = activeSpreadIdx + delta;
        if (nextSp < 0) {
          if (data.prevChapter) goToChapter(data.prevChapter);
          return;
        }
        if (nextSp >= spreads.length) {
          if (data.nextChapter) goToChapter(data.nextChapter);
          else toast("End of chapter reached", { variant: "info" });
          return;
        }
        setCurrentPage(spreads[nextSp][0].index);
        window.scrollTo({ top: 0 });
        return;
      }

      const next = currentPage + delta;
      if (next < 0) {
        if (data.prevChapter) goToChapter(data.prevChapter);
        return;
      }
      if (next >= data.pages.length) {
        if (data.nextChapter) goToChapter(data.nextChapter);
        else toast("You've reached the latest page", { variant: "info" });
        return;
      }
      jumpToPage(next);
    },
    [
      data,
      settings.readingMode,
      activeSpreadIdx,
      spreads,
      currentPage,
      goToChapter,
      jumpToPage,
      toast,
    ]
  );

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Desktop keyboard shortcut engine
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      const isRtl = settings.readingDirection === "rtl";

      if (e.key === "Escape") {
        e.preventDefault();
        if (helpOpen) setHelpOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        else router.push(detailHref);
        return;
      }

      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((p) => !p);
        return;
      }

      if (e.key.toLowerCase() === "o") {
        e.preventDefault();
        setDrawerOpen((p) => !p);
        setHudVisible(true);
        return;
      }

      if (e.key.toLowerCase() === "h") {
        e.preventDefault();
        setHudVisible((p) => !p);
        return;
      }

      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (e.key === "[") {
        e.preventDefault();
        if (data?.prevChapter) goToChapter(data.prevChapter);
        return;
      }

      if (e.key === "]") {
        e.preventDefault();
        if (data?.nextChapter) goToChapter(data.nextChapter);
        return;
      }

      if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        const order: ReadingMode[] = ["long_strip", "single_page", "double_page"];
        const next = order[(order.indexOf(settings.readingMode) + 1) % order.length];
        updateSetting("readingMode", next);
        toast(
          `Mode: ${
            next === "long_strip"
              ? "Long Strip"
              : next === "single_page"
                ? "Single Page"
                : "Double Spread"
          }`,
          { variant: "info" }
        );
        return;
      }

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        const next: ReadingDirection = isRtl ? "ltr" : "rtl";
        updateSetting("readingDirection", next);
        toast(`Direction: ${next === "rtl" ? "Right → Left (Manga)" : "Left → Right"}`, {
          variant: "info",
        });
        return;
      }

      if (e.key.toLowerCase() === "v") {
        e.preventDefault();
        const order: FitMode[] = ["fit_width", "fit_height", "original"];
        const next = order[(order.indexOf(settings.fitMode) + 1) % order.length];
        updateSetting("fitMode", next);
        toast(
          `Fit: ${
            next === "fit_width"
              ? "Fit Width"
              : next === "fit_height"
                ? "Fit Height"
                : "Original Size"
          }`,
          { variant: "info" }
        );
        return;
      }

      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
        e.preventDefault();
        stepPage(settings.readingMode === "long_strip" ? 1 : isRtl ? -1 : 1);
        return;
      }

      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
        e.preventDefault();
        stepPage(settings.readingMode === "long_strip" ? -1 : isRtl ? 1 : -1);
        return;
      }

      if (e.key === " " && settings.readingMode !== "long_strip") {
        e.preventDefault();
        stepPage(e.shiftKey ? -1 : 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    settings.readingDirection,
    settings.readingMode,
    settings.fitMode,
    helpOpen,
    drawerOpen,
    router,
    detailHref,
    toggleFullscreen,
    data,
    goToChapter,
    updateSetting,
    stepPage,
    toast,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    const xRatio = e.clientX / window.innerWidth;
    if (settings.readingMode === "long_strip") {
      setHudVisible((p) => !p);
      return;
    }
    const isRtl = settings.readingDirection === "rtl";
    if (xRatio < 0.3) {
      stepPage(isRtl ? 1 : -1);
    } else if (xRatio > 0.7) {
      stepPage(isRtl ? -1 : 1);
    } else {
      setHudVisible((p) => !p);
    }
  };

  const handlePageDimensions = useCallback((idx: number, w: number, h: number) => {
    if (w > h * 1.12) {
      setWidePages((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
    }
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060709] text-slate-300 gap-4">
        <Loader2 className="h-8 w-8 animate-spin text-[#FF5722]" />
        <div className="text-center">
          <p className="font-display text-base font-semibold text-white">
            Loading chapter pages...
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500">
            {sourceId.toUpperCase()} · {chapterId}
          </p>
        </div>
      </div>
    );
  }

  if (error || !data || !data.manga) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060709] px-6 text-center gap-4">
        <AlertTriangle className="h-10 w-10 text-amber-400" />
        <h1 className="font-display text-xl font-bold text-white">
          Failed to load chapter
        </h1>
        <p className="max-w-md text-sm text-slate-400">
          {error || "The chapter images could not be extracted from the source."}
        </p>
        <div className="flex items-center gap-3">
          <Link
            href={detailHref}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#2A2F3A] bg-[#14171C] px-4 text-xs font-medium text-slate-200 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Series
          </Link>
          <button
            type="button"
            onClick={() => loadChapter(true)}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white hover:bg-[#FF6E40]"
          >
            <RotateCw className="h-4 w-4" />
            Retry Live Fetch
          </button>
        </div>
      </div>
    );
  }

  const totalPages = data.pages.length;
  const activeSpread = spreads[activeSpreadIdx] ?? [];
  const orderedSpread =
    settings.readingDirection === "rtl" && activeSpread.length === 2
      ? [activeSpread[1], activeSpread[0]]
      : activeSpread;

  const filterStyle: React.CSSProperties = {
    filter: `brightness(${settings.brightness}%)${
      settings.warmTint ? " sepia(0.14) saturate(0.95)" : ""
    }`,
  };

  return (
    <div
      className="relative min-h-screen w-full bg-[#060709] text-slate-100"
      onMouseMove={bumpHud}
    >
      {/* Top Floating Frosted HUD */}
      <header
        className={`fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between gap-3 border-b border-white/10 bg-[#0B0D10]/85 px-3 sm:px-5 backdrop-blur-xl transition-transform duration-200 ${
          hudVisible || hudPinned || drawerOpen ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={detailHref}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
            title="Back to Series (Esc)"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Link
                href={detailHref}
                className="truncate text-sm font-semibold text-white hover:text-[#FF7A50] transition-colors max-w-[180px] sm:max-w-[300px]"
              >
                {data.manga.title}
              </Link>
              <SourceBadge sourceId={sourceId} compact className="hidden sm:inline-flex" />
              <span
                className={`hidden lg:inline-flex rounded px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                  data.mode === "live"
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-amber-500/15 text-amber-300"
                }`}
              >
                {data.mode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="truncate font-mono">
                {data.chapter?.chapterLabel || chapterId}
              </span>
              {progressSavedAt && (
                <span className="hidden md:inline-flex items-center gap-1 text-emerald-400/80 font-mono text-[10px]">
                  <CheckCircle2 className="h-3 w-3" />
                  Saved {progressSavedAt}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center Chapter Switcher */}
        <div className="hidden md:flex items-center gap-1.5">
          <button
            type="button"
            disabled={!data.prevChapter}
            onClick={() => goToChapter(data.prevChapter)}
            title="Previous Chapter ([)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            value={chapterId}
            onChange={(e) => {
              const found = data.allChapters.find((c) => c.externalId === e.target.value);
              if (found) goToChapter(found);
            }}
            aria-label="Select chapter"
            className="h-8 max-w-[210px] rounded-lg border border-white/10 bg-[#14171C] px-2.5 font-mono text-xs text-slate-100 focus:border-[#FF5722] focus:outline-none"
          >
            {data.allChapters.map((c) => (
              <option key={c.externalId} value={c.externalId} className="bg-[#14171C]">
                {c.chapterLabel}
                {c.title && c.title !== c.chapterLabel ? ` — ${c.title.slice(0, 28)}` : ""}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!data.nextChapter}
            onClick={() => goToChapter(data.nextChapter)}
            title="Next Chapter (])"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Right Reader Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline-flex items-center rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs font-semibold text-white">
            {String(currentPage + 1).padStart(2, "0")} / {String(totalPages).padStart(2, "0")}
          </span>

          <button
            type="button"
            onClick={() => setHudPinned((p) => !p)}
            title={hudPinned ? "Unpin HUD (auto-hide)" : "Pin HUD open"}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
              hudPinned
                ? "border-[#FF5722]/60 bg-[#FF5722]/20 text-[#FF7A50]"
                : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            {hudPinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            title="Keyboard Shortcuts (?)"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Keyboard className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen (F)"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((p) => !p)}
            title="Reader Settings (O)"
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              drawerOpen
                ? "border-[#FF5722] bg-[#FF5722] text-white"
                : "border-white/10 bg-white/5 text-slate-100 hover:bg-white/10"
            }`}
          >
            <Settings2 className="h-4 w-4" />
            <span className="hidden lg:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* Main Manga Reading Surface */}
      <main
        onClick={handleCanvasClick}
        style={filterStyle}
        className={`w-full min-h-screen cursor-pointer ${
          settings.readingMode === "long_strip"
            ? "flex flex-col items-center pt-16 pb-28 px-1 sm:px-4"
            : "flex flex-col items-center justify-center py-6 px-2"
        }`}
      >
        {data.note && (
          <div className="mb-4 rounded-lg border border-white/10 bg-[#12151B]/80 px-3 py-1.5 font-mono text-[11px] text-slate-400">
            {data.note}
          </div>
        )}

        {settings.readingMode === "long_strip" ? (
          <div
            className="flex flex-col items-center w-full"
            style={{ gap: `${settings.pageGapPx}px` }}
          >
            {data.pages.map((page, idx) => (
              <div
                key={page.index}
                ref={(el) => {
                  pageRefs.current[idx] = el;
                }}
                className="flex justify-center w-full"
              >
                <ReaderPageImage
                  page={page}
                  fitMode={settings.fitMode}
                  readingMode="long_strip"
                  zoomPercent={settings.zoomPercent}
                  maxWidthPx={settings.maxWidthPx}
                  onDimensions={handlePageDimensions}
                  priority={idx < 3 || Math.abs(idx - currentPage) <= 2}
                />
              </div>
            ))}
          </div>
        ) : settings.readingMode === "single_page" ? (
          <div className="flex min-h-[90vh] w-full items-center justify-center">
            {data.pages[currentPage] && (
              <ReaderPageImage
                key={data.pages[currentPage].index}
                page={data.pages[currentPage]}
                fitMode={settings.fitMode}
                readingMode="single_page"
                zoomPercent={settings.zoomPercent}
                maxWidthPx={settings.maxWidthPx}
                onDimensions={handlePageDimensions}
                priority
              />
            )}
          </div>
        ) : (
          /* Double-Page Spread Mode */
          <div className="flex min-h-[90vh] w-full items-center justify-center">
            <div className="flex items-center justify-center gap-1 max-w-[98vw]">
              {orderedSpread.map((p) => (
                <div
                  key={p.index}
                  className={orderedSpread.length === 2 ? "max-w-[49vw]" : "max-w-[96vw]"}
                >
                  <ReaderPageImage
                    page={p}
                    fitMode={settings.fitMode}
                    readingMode="double_page"
                    zoomPercent={settings.zoomPercent}
                    maxWidthPx={settings.maxWidthPx}
                    onDimensions={handlePageDimensions}
                    priority
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* End of Chapter Transition Card */}
        {(settings.readingMode === "long_strip" || currentPage >= totalPages - 1) && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-10 w-full max-w-xl rounded-2xl border border-[#252A34] bg-[#111419] p-6 text-center space-y-4"
          >
            <div className="space-y-1">
              <p className="font-mono text-[11px] uppercase tracking-widest text-slate-500">
                Finished Reading
              </p>
              <h2 className="font-display text-lg font-bold text-white">
                {data.chapter?.chapterLabel}
                {data.chapter?.title && data.chapter.title !== data.chapter.chapterLabel
                  ? ` — ${data.chapter.title}`
                  : ""}
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {data.prevChapter && (
                <button
                  type="button"
                  onClick={() => goToChapter(data.prevChapter)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#2A2F3A] bg-[#181C24] px-4 text-xs font-medium text-slate-200 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {data.prevChapter.chapterLabel}
                </button>
              )}

              {data.nextChapter ? (
                <button
                  type="button"
                  onClick={() => goToChapter(data.nextChapter)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-6 text-sm font-semibold text-white shadow-lg shadow-[#FF5722]/25 hover:bg-[#FF6E40]"
                >
                  Next: {data.nextChapter.chapterLabel}
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <Link
                  href={detailHref}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-6 text-sm font-semibold text-white hover:bg-[#FF6E40]"
                >
                  Back to Series
                </Link>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Subtle Corner Page Counter when HUD is hidden */}
      {settings.showPageNumberBadge && !hudVisible && !hudPinned && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-40 rounded-full border border-white/10 bg-black/70 px-3 py-1 font-mono text-[11px] text-slate-200 backdrop-blur-md">
          {currentPage + 1} / {totalPages}
        </div>
      )}

      {/* Bottom Floating Scrubber HUD */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#0B0D10]/88 px-4 sm:px-6 py-3 backdrop-blur-xl transition-transform duration-200 ${
          hudVisible || hudPinned || drawerOpen ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto flex max-w-4xl items-center gap-3 sm:gap-4">
          <button
            type="button"
            disabled={!data.prevChapter}
            onClick={() => goToChapter(data.prevChapter)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <span className="w-10 text-right font-mono text-xs text-slate-300 shrink-0">
            {currentPage + 1}
          </span>

          <input
            type="range"
            min={0}
            max={Math.max(0, totalPages - 1)}
            value={currentPage}
            onChange={(e) => jumpToPage(Number(e.target.value))}
            aria-label="Page scrubber"
            className={`koma-slider flex-1 ${
              settings.readingDirection === "rtl" && settings.readingMode !== "long_strip"
                ? "rotate-180"
                : ""
            }`}
          />

          <span className="w-10 font-mono text-xs text-slate-400 shrink-0">
            {totalPages}
          </span>

          <button
            type="button"
            disabled={!data.nextChapter}
            onClick={() => goToChapter(data.nextChapter)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-30"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </footer>

      {/* Slide-Over Reader Settings Drawer */}
      <aside
        className={`fixed inset-y-0 right-0 z-[60] w-80 max-w-[92vw] overflow-y-auto border-l border-[#252A34] bg-[#101318]/98 p-5 shadow-2xl backdrop-blur-xl transition-transform duration-200 ${
          drawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
        aria-label="Reader Settings"
      >
        <div className="flex items-center justify-between border-b border-[#22262E] pb-3.5">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-[#FF5722]" />
            <h2 className="font-display text-sm font-semibold text-white">
              Reader Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-[#1E232C] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6 text-xs">
          {/* Reading Mode */}
          <div className="space-y-2">
            <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
              Reading Mode (M)
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "long_strip", label: "Strip", icon: ScrollText },
                  { id: "single_page", label: "Single", icon: RectangleVertical },
                  { id: "double_page", label: "Spread", icon: Columns2 },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = settings.readingMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateSetting("readingMode", m.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border py-2.5 font-medium transition-colors ${
                      active
                        ? "border-[#FF5722] bg-[#FF5722]/15 text-[#FF7A50]"
                        : "border-[#22262E] bg-[#14171C] text-slate-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direction */}
          {settings.readingMode !== "long_strip" && (
            <div className="space-y-2">
              <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                Reading Direction (R)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "rtl", label: "RTL (Manga)" },
                    { id: "ltr", label: "LTR (Webtoon)" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => updateSetting("readingDirection", d.id)}
                    className={`rounded-xl border py-2 font-medium transition-colors ${
                      settings.readingDirection === d.id
                        ? "border-[#FF5722] bg-[#FF5722]/15 text-[#FF7A50]"
                        : "border-[#22262E] bg-[#14171C] text-slate-400 hover:text-white"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Fit Mode */}
          <div className="space-y-2">
            <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
              Page Scaling (V)
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "fit_width", label: "Width" },
                  { id: "fit_height", label: "Height" },
                  { id: "original", label: "Original" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateSetting("fitMode", f.id)}
                  className={`rounded-xl border py-2 font-medium transition-colors ${
                    settings.fitMode === f.id
                      ? "border-[#FF5722] bg-[#FF5722]/15 text-[#FF7A50]"
                      : "border-[#22262E] bg-[#14171C] text-slate-400 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Max Width Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                Container Width
              </label>
              <span className="font-mono text-slate-200">{settings.maxWidthPx}px</span>
            </div>
            <input
              type="range"
              min={640}
              max={1600}
              step={40}
              value={settings.maxWidthPx}
              onChange={(e) => updateSetting("maxWidthPx", Number(e.target.value))}
              className="koma-slider w-full"
            />
          </div>

          {/* Zoom Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                Zoom Scale
              </label>
              <span className="font-mono text-slate-200">{settings.zoomPercent}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={160}
              step={5}
              value={settings.zoomPercent}
              onChange={(e) => updateSetting("zoomPercent", Number(e.target.value))}
              className="koma-slider w-full"
            />
          </div>

          {/* Strip Page Gap */}
          {settings.readingMode === "long_strip" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                  Page Gap
                </label>
                <span className="font-mono text-slate-200">
                  {settings.pageGapPx === 0 ? "Seamless" : `${settings.pageGapPx}px`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                step={2}
                value={settings.pageGapPx}
                onChange={(e) => updateSetting("pageGapPx", Number(e.target.value))}
                className="koma-slider w-full"
              />
            </div>
          )}

          {/* Ambient Brightness */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                <Sun className="h-3 w-3" />
                Brightness
              </label>
              <span className="font-mono text-slate-200">{settings.brightness}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={120}
              step={5}
              value={settings.brightness}
              onChange={(e) => updateSetting("brightness", Number(e.target.value))}
              className="koma-slider w-full"
            />
          </div>

          {/* Preload Ahead */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold uppercase tracking-wider text-[10px] text-slate-400">
                Preload Pages Ahead
              </label>
              <span className="font-mono text-slate-200">{settings.preloadCount}</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={settings.preloadCount}
              onChange={(e) => updateSetting("preloadCount", Number(e.target.value))}
              className="koma-slider w-full"
            />
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 border-t border-[#22262E] pt-4">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-slate-300">Offset Cover in Spread</span>
              <input
                type="checkbox"
                checked={settings.doublePageOffset}
                onChange={(e) => updateSetting("doublePageOffset", e.target.checked)}
                className="accent-[#FF5722] h-4 w-4 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-slate-300">Warm Paper Tint</span>
              <input
                type="checkbox"
                checked={settings.warmTint}
                onChange={(e) => updateSetting("warmTint", e.target.checked)}
                className="accent-[#FF5722] h-4 w-4 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-slate-300">Auto-Hide HUD</span>
              <input
                type="checkbox"
                checked={settings.autoHideHud}
                onChange={(e) => updateSetting("autoHideHud", e.target.checked)}
                className="accent-[#FF5722] h-4 w-4 rounded"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-slate-300">Show Corner Page Pill</span>
              <input
                type="checkbox"
                checked={settings.showPageNumberBadge}
                onChange={(e) => updateSetting("showPageNumberBadge", e.target.checked)}
                className="accent-[#FF5722] h-4 w-4 rounded"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => loadChapter(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#2A2F3A] bg-[#161A21] py-2.5 font-medium text-slate-200 hover:border-[#FF5722]/50 hover:text-white transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Reload Chapter Images
          </button>
        </div>
      </aside>

      {/* Keyboard Shortcuts Guide Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setHelpOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#2A2F3A] bg-[#12151B] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#22262E] pb-3">
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#FF5722]" />
                Desktop Shortcuts
              </h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#1D2129]">
              {KEYBOARD_GUIDE.map((row) => (
                <div
                  key={row.keys}
                  className="flex items-center justify-between gap-4 py-2 text-xs"
                >
                  <span className="text-slate-300">{row.desc}</span>
                  <kbd className="shrink-0 rounded-md border border-[#2A2F3A] bg-[#0B0D10] px-2 py-0.5 font-mono text-[10px] text-[#FF7A50]">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
