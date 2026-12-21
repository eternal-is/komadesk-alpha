"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Play,
  Info,
  RefreshCw,
  ChevronRight,
  Flame,
  Clock,
  Sparkles,
  BookOpen,
  Trophy,
} from "lucide-react";
import {
  SOURCE_IDS,
  SOURCE_META,
  type NormalizedMangaSummary,
  type SourceId,
} from "@/lib/types";
import { MangaCover } from "./MangaCover";
import { MangaCard } from "./MangaCard";
import { SourceBadge } from "./SourceBadge";

interface ContinueReadingItem {
  progressId: number;
  pageIndex: number;
  totalPages: number;
  scrollRatio: number;
  completed: boolean;
  updatedAt: string;
  chapterExternalId: string;
  chapterLabel: string;
  chapterTitle: string;
  mangaId: number;
  sourceId: SourceId;
  externalSlug: string;
  title: string;
  coverUrl: string;
  fallbackCover: string;
  format: string;
  latestChapterText: string;
}

interface SourceStatusInfo {
  live: boolean;
  latencyMs: number;
  count: number;
  mode: "live" | "cached";
  note?: string;
}

interface TrendingEntry {
  rank: number;
  score: number;
  reason: string;
  ageLabel: string;
  manga: NormalizedMangaSummary;
}

const SPOTLIGHT_SLIDES = [
  {
    sourceId: "mangahub" as SourceId,
    externalSlug: "kurogane-rain-protocol",
    title: "Kurogane: Rain Protocol",
    subtitle: "Offline-ready flagship Seinen • Crisp monochrome ink reader",
    description:
      "In the drowned wards of Neo-Edo 2094, rogue shrine courier Kenji Kurogane carries the last vermilion-forged blade capable of severing neural contracts across perpetual monsoon skies.",
    coverUrl: "/images/cover-kurogane.png",
    genres: ["Seinen", "Action", "Cyberpunk", "Samurai"],
    chapterId: "chapter-14",
    chapterLabel: "Ch. 14",
    rating: "4.9",
    format: "Manga",
  },
  {
    sourceId: "mangageko" as SourceId,
    externalSlug: "magic-emperor-mg1",
    title: "Magic Emperor",
    subtitle: "Live on MangaGeko (mgeko.cc) • 940+ chapters streamed direct",
    description:
      "Betrayed and slain by seven emperors, demonic mastermind Zhuo Yifan awakens inside the body of a humble steward — wielding the ancient Book of Nine Secrets to claw back his throne.",
    coverUrl: "https://imgsrv5.com/avatar/288x412/media/manga_covers/magic-emperor-mg1.webp",
    fallbackCover: "/images/cover-lotus.png",
    genres: ["Action", "Martial Arts", "Fantasy", "Adventure"],
    chapterId: "magic-emperor-mg1-chapter-945-eng-li",
    chapterLabel: "Ch. 945",
    rating: "4.8",
    format: "Manhua",
  },
  {
    sourceId: "mangakatana" as SourceId,
    externalSlug: "the-witch-and-the-mercenary.27439",
    title: "The Witch and the Mercenary",
    subtitle: "Live on MangaKatana (mangakatana.com) • 82+ live chapters proxied",
    description:
      "When the era of witch hunts draws to a close, veteran mercenary Zig accepts one final contract: escort the feared witch Shasha across the perilous sea to a continent where magic still breathes.",
    coverUrl: "https://mangakatana.com/imgs/cover/09c/26/7f26f.jpg",
    fallbackCover: "/images/cover-vermilion.png",
    genres: ["Fantasy", "Seinen", "Adventure", "Action"],
    chapterId: "c1",
    chapterLabel: "Ch. 1",
    rating: "4.85",
    format: "Manga",
  },
];

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function DiscoverView() {
  const [slideIdx, setSlideIdx] = useState(0);
  const [continueList, setContinueList] = useState<ContinueReadingItem[]>([]);
  const [sourceFilter, setSourceFilter] = useState<SourceId | "all">("all");
  const [feedMode, setFeedMode] = useState<"popular" | "latest">("popular");
  const [feedItems, setFeedItems] = useState<NormalizedMangaSummary[]>([]);
  const [sourceStatus, setSourceStatus] = useState<Record<string, SourceStatusInfo>>({});
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [trending, setTrending] = useState<TrendingEntry[]>([]);

  // Trending Today rail is served from the persisted Featured snapshot — instant
  useEffect(() => {
    let cancelled = false;
    fetch("/api/featured?range=today")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.entries) setTrending(d.entries.slice(0, 8));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const slide = SPOTLIGHT_SLIDES[slideIdx];

  // Auto-advance spotlight subtly every 11s
  useEffect(() => {
    const t = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SPOTLIGHT_SLIDES.length);
    }, 11000);
    return () => clearInterval(t);
  }, []);

  // Load Continue Reading shelf from PostgreSQL
  useEffect(() => {
    fetch("/api/progress?limit=8")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.items) setContinueList(d.items);
      })
      .catch(() => {});
  }, []);

  const loadFeed = useCallback(
    async (src: SourceId | "all", mode: "popular" | "latest", force = false) => {
      if (force) setRefreshing(true);
      else setLoadingFeed(true);
      try {
        const res = await fetch(
          `/api/browse?source=${src}&mode=${mode}&page=1${force ? "&refresh=1" : ""}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            items: NormalizedMangaSummary[];
            sourceStatus: Record<string, SourceStatusInfo>;
          };
          setFeedItems((data.items ?? []).slice(0, 28));
          setSourceStatus(data.sourceStatus ?? {});
        }
      } catch {
        // silent
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadFeed(sourceFilter, feedMode);
    }, 0);
    return () => clearTimeout(t);
  }, [sourceFilter, feedMode, loadFeed]);

  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-6 space-y-10">
      {/* Compact Atmospheric Hero Spotlight */}
      <section className="relative overflow-hidden rounded-2xl border border-[#22262E] bg-[#12151B]">
        {/* Blurred Atmospheric Backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <MangaCover
            src={slide.coverUrl}
            fallbackSrc={slide.fallbackCover || "/images/cover-kurogane.png"}
            sourceId={slide.sourceId}
            alt=""
            priority
            className="h-full w-full scale-110 opacity-30 blur-2xl saturate-125"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D10] via-[#0B0D10]/85 to-[#0B0D10]/35" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-transparent to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-6 sm:p-8 lg:p-10">
          <div className="max-w-2xl space-y-4 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FF5722]/35 bg-[#FF5722]/15 px-2 py-0.5 text-[11px] font-medium text-[#FF7A50]">
                <Sparkles className="h-3 w-3" />
                Featured Spotlight
              </span>
              <SourceBadge sourceId={slide.sourceId} />
              <span className="font-mono text-xs text-slate-400">
                ★ {slide.rating} • {slide.format}
              </span>
            </div>

            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                {slide.title}
              </h1>
              <p className="text-xs font-medium text-slate-400">{slide.subtitle}</p>
            </div>

            <p className="line-clamp-3 text-sm leading-relaxed text-slate-300/90 max-w-xl">
              {slide.description}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {slide.genres.map((g) => (
                <Link
                  key={g}
                  href={`/browse?genre=${encodeURIComponent(g)}`}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300 hover:border-[#FF5722]/50 hover:text-white transition-colors"
                >
                  {g}
                </Link>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href={`/read/${slide.sourceId}/${encodeURIComponent(slide.externalSlug)}/${encodeURIComponent(slide.chapterId)}`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-5 text-sm font-semibold text-white shadow-lg shadow-[#FF5722]/25 hover:bg-[#FF6E40] transition-all active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                Read {slide.chapterLabel}
              </Link>
              <Link
                href={`/manga/${slide.sourceId}/${encodeURIComponent(slide.externalSlug)}`}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-slate-100 backdrop-blur-md hover:bg-white/10 transition-colors"
              >
                <Info className="h-4 w-4" />
                Series Details
              </Link>

              {/* Slide switcher pills */}
              <div className="ml-auto sm:ml-4 flex items-center gap-1.5">
                {SPOTLIGHT_SLIDES.map((s, idx) => (
                  <button
                    key={s.externalSlug}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Spotlight ${s.title}`}
                    className={`h-2 rounded-full transition-all ${
                      idx === slideIdx
                        ? "w-7 bg-[#FF5722]"
                        : "w-2 bg-white/25 hover:bg-white/45"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Crisp Floating 2:3 Poster Artwork */}
          <Link
            href={`/manga/${slide.sourceId}/${encodeURIComponent(slide.externalSlug)}`}
            className="hidden md:block relative h-[252px] w-[168px] lg:h-[276px] lg:w-[184px] shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-2xl shadow-black/80 transition-transform duration-300 hover:scale-[1.03]"
          >
            <MangaCover
              src={slide.coverUrl}
              fallbackSrc={slide.fallbackCover || "/images/cover-kurogane.png"}
              sourceId={slide.sourceId}
              alt={slide.title}
              priority
              className="h-full w-full"
            />
          </Link>
        </div>
      </section>

      {/* Continue Reading Shelf (PostgreSQL backed) */}
      {continueList.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <BookOpen className="h-4 w-4 text-[#FF5722]" />
              <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                Continue Reading
              </h2>
              <span className="font-mono text-xs text-slate-500">
                {continueList.length}
              </span>
            </div>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-white transition-colors"
            >
              Full history
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {continueList.slice(0, 4).map((item) => {
              const pct = item.completed
                ? 100
                : Math.min(
                    98,
                    Math.max(
                      8,
                      Math.round(((item.pageIndex + 1) / Math.max(1, item.totalPages)) * 100)
                    )
                  );
              return (
                <Link
                  key={item.mangaId}
                  href={`/read/${item.sourceId}/${encodeURIComponent(item.externalSlug)}/${encodeURIComponent(item.chapterExternalId)}`}
                  className="group relative flex items-center gap-3.5 overflow-hidden rounded-xl border border-[#22262E] bg-[#14171C] p-3 hover:border-[#3A4150] hover:bg-[#191D24] transition-all"
                >
                  <MangaCover
                    src={item.coverUrl}
                    fallbackSrc={item.fallbackCover}
                    sourceId={item.sourceId}
                    alt={item.title}
                    className="h-[88px] w-[60px] shrink-0 rounded-lg border border-[#252A34]"
                  />
                  <div className="flex flex-1 flex-col justify-between min-w-0 h-[84px]">
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <SourceBadge sourceId={item.sourceId} compact />
                        <span className="font-mono text-[10px] text-slate-500 shrink-0">
                          {formatRelativeTime(item.updatedAt)}
                        </span>
                      </div>
                      <h3 className="mt-1.5 truncate text-sm font-semibold text-slate-100 group-hover:text-white">
                        {item.title}
                      </h3>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-[#FF7A50] font-medium truncate">
                          {item.chapterLabel}
                        </span>
                        <span className="text-slate-400 shrink-0">
                          {item.completed
                            ? "Done"
                            : `p. ${item.pageIndex + 1}/${item.totalPages}`}
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[#242933]">
                        <div
                          className="h-full rounded-full bg-[#FF5722] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Trending Today rail -> Featured board */}
      {trending.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 text-[#FF5722]" />
              <h2 className="font-display text-lg font-semibold tracking-tight text-white">
                Trending Today
              </h2>
              <span className="hidden sm:inline font-mono text-[11px] text-slate-500">
                new chapters in the last 24h
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/featured?range=all"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#22262E] bg-[#13161B] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-[#343B49] hover:text-white transition-colors"
              >
                <Trophy className="h-3 w-3 text-[#FBBF24]" />
                All Time
              </Link>
              <Link
                href="/featured?range=today"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#FF7A50] hover:text-[#FF5722] transition-colors"
              >
                Full board
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
            {trending.map((entry) => {
              const m = entry.manga;
              const href = `/manga/${m.sourceId}/${encodeURIComponent(m.externalSlug)}`;
              const medal =
                entry.rank === 1 ? "#FBBF24" : entry.rank === 2 ? "#CBD5E1" : entry.rank === 3 ? "#D97706" : "#475569";
              return (
                <Link
                  key={`${m.sourceId}:${m.externalSlug}`}
                  href={href}
                  className="group flex w-[248px] shrink-0 items-center gap-3 rounded-xl border border-[#22262E] bg-[#12151B] p-2.5 hover:border-[#3A4150] hover:bg-[#171B23] transition-colors"
                >
                  <div className="relative w-[54px] shrink-0">
                    <MangaCover
                      src={m.coverUrl}
                      fallbackSrc={m.fallbackCover}
                      sourceId={m.sourceId}
                      alt={m.title}
                      className="aspect-[2/3] w-full rounded-lg border border-[#252A34]"
                    />
                    <span
                      className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono text-[10px] font-bold text-[#0B0D10] shadow"
                      style={{ backgroundColor: medal }}
                    >
                      {entry.rank}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <SourceBadge sourceId={m.sourceId} compact />
                      <span className="ml-auto font-mono text-[10px] text-slate-500">
                        {entry.ageLabel}
                      </span>
                    </div>
                    <h3 className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-slate-100 group-hover:text-white transition-colors">
                      {m.title}
                    </h3>
                    <p
                      className="mt-0.5 line-clamp-1 text-[10.5px] font-medium text-[#FF7A50]/85"
                      title={entry.reason}
                    >
                      {entry.reason}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Unified Live Multi-Source Feed */}
      <section className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold tracking-tight text-white mr-2">
              {feedMode === "popular" ? "Trending Catalog" : "Latest Updates"}
            </h2>

            {/* Source Filter Tabs */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#22262E] bg-[#101216] p-1">
              <button
                type="button"
                onClick={() => setSourceFilter("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  sourceFilter === "all"
                    ? "bg-[#FF5722] text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                All
              </button>
              {SOURCE_IDS.map((sid) => {
                const st = sourceStatus[sid];
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => setSourceFilter(sid)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      sourceFilter === sid
                        ? "bg-[#222731] text-white"
                        : "text-slate-400 hover:text-slate-100"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${SOURCE_META[sid].dotClass}`} />
                    {SOURCE_META[sid].name}
                    {st && (
                      <span className="hidden xl:inline font-mono text-[9px] text-slate-500">
                        {st.live ? `${st.latencyMs}ms` : "idx"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Toggle */}
            <div className="inline-flex items-center rounded-xl border border-[#22262E] bg-[#101216] p-1">
              <button
                type="button"
                onClick={() => setFeedMode("popular")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  feedMode === "popular"
                    ? "bg-[#1E232C] text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-[#FF7A50]" />
                Popular
              </button>
              <button
                type="button"
                onClick={() => setFeedMode("latest")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  feedMode === "latest"
                    ? "bg-[#1E232C] text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-sky-400" />
                Latest
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadFeed(sourceFilter, feedMode, true)}
              disabled={refreshing}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-white transition-colors disabled:opacity-50"
              title="Refresh live source feeds"
              aria-label="Refresh feed"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin text-[#FF5722]" : ""}`} />
            </button>

            <Link
              href={`/browse?source=${sourceFilter}&mode=${feedMode}`}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#22262E] bg-[#13161B] px-3 text-xs font-medium text-slate-300 hover:border-[#343B49] hover:text-white transition-colors whitespace-nowrap"
            >
              Explore all
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* High-Density 2:3 Poster Grid */}
        {loadingFeed ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 lg:gap-5">
            {Array.from({ length: 14 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="aspect-[2/3] w-full rounded-xl skeleton-shimmer border border-[#1E222B]" />
                <div className="h-3.5 w-4/5 rounded skeleton-shimmer" />
                <div className="h-3 w-1/2 rounded skeleton-shimmer" />
              </div>
            ))}
          </div>
        ) : feedItems.length === 0 ? (
          <div className="rounded-2xl border border-[#22262E] bg-[#12151A] py-16 text-center">
            <p className="text-sm text-slate-300">No titles loaded from this source right now.</p>
            <button
              type="button"
              onClick={() => loadFeed(sourceFilter, feedMode, true)}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6E40]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Live Sync
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 lg:gap-5">
            {feedItems.map((item, idx) => (
              <MangaCard
                key={`${item.sourceId}:${item.externalSlug}`}
                item={item}
                showSource={sourceFilter === "all"}
                priority={idx < 7}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
