"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Compass,
  Flame,
  Library,
  Globe,
  Bell,
  History,
  Settings,
  ArrowRight,
  Link2,
  Loader2,
  X,
} from "lucide-react";
import {
  parseDirectMangaUrl,
  SOURCE_IDS,
  SOURCE_META,
  type NormalizedMangaSummary,
  type SourceId,
} from "@/lib/types";
import { MangaCover } from "./MangaCover";
import { SourceBadge } from "./SourceBadge";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  initialMode?: "search" | "url";
}

const QUICK_ROUTES = [
  { label: "Discover", desc: "Unified spotlight & trending across all sources", href: "/", icon: Compass },
  { label: "Featured", desc: "Trending today, this month, this year & all time", href: "/featured", icon: Flame },
  { label: "Trending Today", desc: "Jump straight to the 24-hour release board", href: "/featured?range=today", icon: Flame },
  { label: "All Time Hall of Fame", desc: "Lifetime popularity across every provider", href: "/featured?range=all", icon: Flame },
  { label: "My Library", desc: "Saved manga, reading status & unread tracker", href: "/library", icon: Library },
  { label: "Browse Sources", desc: "Explore MangaHub, MangaGeko & MangaKatana live", href: "/browse", icon: Globe },
  { label: "Browse MangaHub", desc: "Switch directly to MangaHub connector", href: "/browse?source=mangahub", icon: Globe },
  { label: "Browse MangaGeko", desc: "Switch directly to live mgeko.cc feed", href: "/browse?source=mangageko", icon: Globe },
  { label: "Browse MangaKatana", desc: "Switch directly to live mangakatana.com feed", href: "/browse?source=mangakatana", icon: Globe },
  { label: "Chapter Updates", desc: "Latest synced chapters from library series", href: "/updates", icon: Bell },
  { label: "Reading History", desc: "Resume recently opened chapters", href: "/history", icon: History },
  { label: "Sources & Reader Settings", desc: "Test live latency, mirrors, tokens & shortcuts", href: "/settings", icon: Settings },
];

export function CommandPalette({ open, onClose, initialMode = "search" }: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceId | "all">("all");
  const [results, setResults] = useState<NormalizedMangaSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const parsedUrl = useMemo(() => parseDirectMangaUrl(query), [query]);

  const handleClose = () => {
    setQuery("");
    setResults([]);
    setLoading(false);
    setActiveIndex(0);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || parsedUrl) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/browse?source=${sourceFilter}&q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = (await res.json()) as { items?: NormalizedMangaSummary[] };
          setResults((data.items ?? []).slice(0, 14));
          setActiveIndex(0);
        }
      } catch {
        // aborted
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, sourceFilter, open, parsedUrl]);

  const visibleResults = query.trim().length >= 2 && !parsedUrl ? results : [];

  const navigate = (href: string) => {
    handleClose();
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      handleClose();
      return;
    }
    if (parsedUrl && e.key === "Enter") {
      e.preventDefault();
      navigate(`/manga/${parsedUrl.sourceId}/${encodeURIComponent(parsedUrl.externalSlug)}`);
      return;
    }
    const listLen = query.trim().length >= 2 ? visibleResults.length : QUICK_ROUTES.length;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (listLen > 0 ? (prev + 1) % listLen : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (listLen > 0 ? (prev - 1 + listLen) % listLen : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (query.trim().length >= 2) {
        if (visibleResults[activeIndex]) {
          const m = visibleResults[activeIndex];
          navigate(`/manga/${m.sourceId}/${encodeURIComponent(m.externalSlug)}`);
        } else {
          navigate(`/browse?source=${sourceFilter}&q=${encodeURIComponent(query.trim())}`);
        }
      } else if (QUICK_ROUTES[activeIndex]) {
        navigate(QUICK_ROUTES[activeIndex].href);
      }
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/75 pt-[10vh] px-4 backdrop-blur-sm"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Manga Search"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#2A2F3A] bg-[#111419] shadow-2xl shadow-black/80"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-3 border-b border-[#22262E] px-4 py-3.5">
          {parsedUrl || initialMode === "url" ? (
            <Link2 className="h-5 w-5 text-[#FF5722] shrink-0" />
          ) : (
            <Search className="h-5 w-5 text-slate-400 shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              initialMode === "url"
                ? "Paste a mangakatana.com, mgeko.cc, or mangahub.io manga URL..."
                : "Search across MangaHub, MangaGeko & MangaKatana — or paste a URL..."
            }
            className="flex-1 bg-transparent text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-[#FF5722] shrink-0" />}
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-md p-1 text-slate-500 hover:bg-[#1B1F27] hover:text-slate-200"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center rounded-md border border-[#2A2F3A] bg-[#181C23] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        {/* Source Filter Pills */}
        <div className="flex items-center justify-between gap-2 border-b border-[#1D2129] bg-[#0D1014] px-4 py-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSourceFilter("all")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                sourceFilter === "all"
                  ? "bg-[#FF5722] text-white"
                  : "text-slate-400 hover:bg-[#1B1F27] hover:text-slate-200"
              }`}
            >
              All Sources
            </button>
            {SOURCE_IDS.map((sid) => (
              <button
                key={sid}
                type="button"
                onClick={() => setSourceFilter(sid)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  sourceFilter === sid
                    ? "bg-[#222731] text-white border border-[#343B49]"
                    : "text-slate-400 hover:bg-[#1B1F27] hover:text-slate-200 border border-transparent"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${SOURCE_META[sid].dotClass}`} />
                {SOURCE_META[sid].name}
              </button>
            ))}
          </div>
          {query.trim().length >= 2 && !parsedUrl && (
            <button
              type="button"
              onClick={() =>
                navigate(`/browse?source=${sourceFilter}&q=${encodeURIComponent(query.trim())}`)
              }
              className="text-xs text-[#FF7A50] hover:text-[#FF5722] font-medium whitespace-nowrap shrink-0"
            >
              View full results →
            </button>
          )}
        </div>

        {/* Body Results */}
        <div className="max-h-[58vh] overflow-y-auto p-2">
          {parsedUrl ? (
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/manga/${parsedUrl.sourceId}/${encodeURIComponent(parsedUrl.externalSlug)}`
                )
              }
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#FF5722]/40 bg-[#FF5722]/10 p-3.5 text-left hover:bg-[#FF5722]/15 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FF5722]/20 text-[#FF7A50] shrink-0">
                  <Link2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">Open Direct Manga URL</span>
                    <SourceBadge sourceId={parsedUrl.sourceId} compact />
                  </div>
                  <p className="font-mono text-xs text-slate-300 truncate mt-0.5">
                    slug: {parsedUrl.externalSlug}
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-[#FF7A50] shrink-0" />
            </button>
          ) : query.trim().length >= 2 ? (
            loading && visibleResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-400 gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-[#FF5722]" />
                <p className="text-xs">Querying MangaHub, MangaGeko &amp; MangaKatana live...</p>
              </div>
            ) : visibleResults.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-300">No matches for &ldquo;{query.trim()}&rdquo;</p>
                <p className="text-xs text-slate-500 mt-1">
                  Try another title, switch source filter, or paste a direct series URL.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {visibleResults.map((item, idx) => (
                  <button
                    key={`${item.sourceId}:${item.externalSlug}`}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() =>
                      navigate(
                        `/manga/${item.sourceId}/${encodeURIComponent(item.externalSlug)}`
                      )
                    }
                    className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors ${
                      idx === activeIndex ? "bg-[#1B1F27]" : "hover:bg-[#171A21]"
                    }`}
                  >
                    <MangaCover
                      src={item.coverUrl}
                      fallbackSrc={item.fallbackCover}
                      sourceId={item.sourceId}
                      alt={item.title}
                      className="h-14 w-10 rounded-lg border border-[#252A34] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-100">{item.title}</p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                        <SourceBadge sourceId={item.sourceId} compact />
                        <span className="font-mono text-slate-300">{item.latestChapterText}</span>
                        <span>•</span>
                        <span>{item.format}</span>
                        {item.inLibrary && (
                          <span className="rounded bg-[#FF5722]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#FF7A50]">
                            In Library
                          </span>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-500 shrink-0 mr-1" />
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="space-y-1">
              <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {initialMode === "url"
                  ? "Supported Direct Links: mangakatana.com/manga/... • mgeko.cc/manga/... • mangahub.io/manga/..."
                  : "Quick Jump"}
              </p>
              {QUICK_ROUTES.map((route, idx) => {
                const Icon = route.icon;
                return (
                  <button
                    key={route.href}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => navigate(route.href)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      idx === activeIndex ? "bg-[#1B1F27] text-white" : "text-slate-300 hover:bg-[#171A21]"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium leading-tight">{route.label}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{route.desc}</p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="flex items-center justify-between border-t border-[#1D2129] bg-[#0D1014] px-4 py-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[#2A2F3A] bg-[#161A20] px-1 font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[#2A2F3A] bg-[#161A20] px-1 font-mono text-[10px]">↵</kbd>
              Open
            </span>
          </div>
          <span className="font-mono text-[10px]">MH • MG • MK Live Aggregator</span>
        </div>
      </div>
    </div>
  );
}
