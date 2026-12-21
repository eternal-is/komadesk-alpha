"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Globe,
  Search,
  Flame,
  Clock,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
  Info,
  Settings,
} from "lucide-react";
import {
  isValidSourceId,
  parseDirectMangaUrl,
  SOURCE_IDS,
  SOURCE_META,
  type NormalizedMangaSummary,
  type SourceId,
} from "@/lib/types";
import { MangaCard } from "@/components/MangaCard";

const GENRE_CHIPS = [
  "all",
  "Action",
  "Fantasy",
  "Seinen",
  "Adventure",
  "Romance",
  "Martial Arts",
  "Sci-Fi",
  "Drama",
  "Comedy",
  "Historical",
  "Mystery",
  "Thriller",
  "Slice of Life",
];

interface SourceStatusInfo {
  live: boolean;
  latencyMs: number;
  count: number;
  mode: "live" | "cached";
  note?: string;
}

function BrowseContent() {
  const sp = useSearchParams();
  return <BrowseInner key={sp.toString()} sp={sp} />;
}

function BrowseInner({ sp }: { sp: ReturnType<typeof useSearchParams> }) {
  const router = useRouter();

  const rawSource = (sp.get("source") || "all").toLowerCase();
  const normSource = rawSource === "mangakakatana" ? "mangakatana" : rawSource;
  const initialSource: SourceId | "all" =
    normSource === "all" ? "all" : isValidSourceId(normSource) ? normSource : "all";

  const [source, setSource] = useState<SourceId | "all">(initialSource);
  const [mode, setMode] = useState<"popular" | "latest">(
    sp.get("mode") === "latest" ? "latest" : "popular"
  );
  const [genre, setGenre] = useState<string>(sp.get("genre") || "all");
  const [queryInput, setQueryInput] = useState<string>(sp.get("q") || "");
  const [activeQuery, setActiveQuery] = useState<string>(sp.get("q") || "");
  const [page, setPage] = useState<number>(1);

  const [items, setItems] = useState<NormalizedMangaSummary[]>([]);
  const [sourceStatus, setSourceStatus] = useState<Record<string, SourceStatusInfo>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // URL query sync is handled cleanly by keying BrowseInner on searchParams string below

  const fetchResults = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        const qs = new URLSearchParams({
          source,
          mode,
          page: String(page),
          genre,
          q: activeQuery,
        });
        if (force) qs.set("refresh", "1");
        const res = await fetch(`/api/browse?${qs.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            items: NormalizedMangaSummary[];
            sourceStatus: Record<string, SourceStatusInfo>;
          };
          setItems(data.items ?? []);
          setSourceStatus(data.sourceStatus ?? {});
        }
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [source, mode, page, genre, activeQuery]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchResults(false);
    }, 0);
    return () => clearTimeout(t);
  }, [fetchResults]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const direct = parseDirectMangaUrl(queryInput);
    if (direct) {
      router.push(
        `/manga/${direct.sourceId}/${encodeURIComponent(direct.externalSlug)}`
      );
      return;
    }
    setPage(1);
    setActiveQuery(queryInput.trim());
  };

  const handleSelectSource = (sid: SourceId | "all") => {
    setSource(sid);
    setPage(1);
  };

  const showMangaHubCacheNotice =
    (source === "mangahub" || source === "all") &&
    sourceStatus.mangahub &&
    !sourceStatus.mangahub.live;

  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-[#FF5722]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Browse Sources
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Live multi-provider search &amp; catalog browser across MangaHub, MangaGeko (mgeko.cc), and MangaKatana (mangakatana.com).
          </p>
        </div>

        {/* Live Telemetry Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(sourceStatus).map(([sid, st]) => {
            if (!isValidSourceId(sid)) return null;
            const meta = SOURCE_META[sid];
            return (
              <span
                key={sid}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#22262E] bg-[#13161B] px-2.5 py-1 text-[11px] font-mono text-slate-300"
                title={st.note || meta.displayAlias}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                <span>{meta.badgeCode}</span>
                <span className={st.live ? "text-emerald-400" : "text-amber-400"}>
                  {st.live ? `LIVE · ${st.latencyMs}ms` : "CACHED"}
                </span>
                <span className="text-slate-500">({st.count})</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Source Tabs + Search Form */}
      <div className="flex flex-col xl:flex-row gap-3 xl:items-center justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-[#22262E] bg-[#101216] p-1 w-fit max-w-full">
          <button
            type="button"
            onClick={() => handleSelectSource("all")}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              source === "all"
                ? "bg-[#FF5722] text-white"
                : "text-slate-400 hover:text-slate-100"
            }`}
          >
            All Sources
          </button>
          {SOURCE_IDS.map((sid) => {
            const meta = SOURCE_META[sid];
            return (
              <button
                key={sid}
                type="button"
                onClick={() => handleSelectSource(sid)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  source === sid
                    ? "bg-[#222731] text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                {meta.name}
                <span className="hidden sm:inline font-mono text-[10px] font-normal text-slate-500">
                  {meta.displayAlias}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search title or paste manga URL..."
              className="h-10 w-full rounded-xl border border-[#22262E] bg-[#13161B] pl-9 pr-16 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#FF5722]/60 focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput("");
                  setActiveQuery("");
                  setPage(1);
                }}
                className="absolute right-12 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-white"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-[#FF5722] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#FF6E40]"
            >
              Go
            </button>
          </form>

          {!activeQuery && (
            <div className="inline-flex items-center rounded-xl border border-[#22262E] bg-[#101216] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("popular");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === "popular"
                    ? "bg-[#1E232C] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-[#FF7A50]" />
                Popular
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("latest");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  mode === "latest"
                    ? "bg-[#1E232C] text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-sky-400" />
                Latest
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchResults(true)}
            disabled={refreshing}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-white transition-colors"
            title="Force fresh live scrape"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin text-[#FF5722]" : ""}`} />
          </button>
        </div>
      </div>

      {/* Genre Chips */}
      {!activeQuery && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {GENRE_CHIPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGenre(g);
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                genre.toLowerCase() === g.toLowerCase()
                  ? "border-[#FF5722]/50 bg-[#FF5722]/15 text-[#FF7A50]"
                  : "border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-slate-200"
              }`}
            >
              {g === "all" ? "All Genres" : g}
            </button>
          ))}
        </div>
      )}

      {/* Optional transparent notice for MangaHub Cloudflare state */}
      {showMangaHubCacheNotice && source === "mangahub" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#FF5722]/25 bg-[#FF5722]/8 px-4 py-3 text-xs text-slate-300">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#FF7A50] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-white">MangaHub indexed archive active:</strong>{" "}
              <code className="font-mono text-[11px] text-slate-200">mangahub.io</code> requires an{" "}
              <code className="font-mono text-[11px] text-[#FF7A50]">x-mhub-access</code> token due to Cloudflare API gating. Add your token in Sources to query live GraphQL, or read our full high-res built-in MangaHub archive below.
            </p>
          </div>
          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#FF5722]/40 bg-[#14171C] px-3 py-1.5 text-xs font-medium text-[#FF7A50] hover:bg-[#FF5722] hover:text-white transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure Token
          </Link>
        </div>
      )}

      {activeQuery && (
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>
            Showing <strong className="text-white font-mono">{items.length}</strong> results for{" "}
            <strong className="text-white">&ldquo;{activeQuery}&rdquo;</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setQueryInput("");
              setActiveQuery("");
              setPage(1);
            }}
            className="text-[#FF7A50] hover:underline"
          >
            Clear search
          </button>
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 lg:gap-5">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-[2/3] rounded-xl skeleton-shimmer border border-[#1E222B]" />
              <div className="h-3.5 w-4/5 rounded skeleton-shimmer" />
              <div className="h-3 w-1/2 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2A2F3A] bg-[#111419] py-20 text-center px-4">
          <Search className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
            No matching manga found
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Try switching to All Sources, broadening your search term, or resetting the genre filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSource("all");
              setGenre("all");
              setQueryInput("");
              setActiveQuery("");
              setPage(1);
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6E40]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 lg:gap-5">
          {items.map((item, idx) => (
            <MangaCard
              key={`${item.sourceId}:${item.externalSlug}`}
              item={item}
              showSource={source === "all"}
              priority={idx < 7}
            />
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {!loading && items.length > 0 && source !== "mangahub" && (
        <div className="flex items-center justify-center gap-3 pt-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => {
              setPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#22262E] bg-[#14171C] px-3.5 text-xs font-medium text-slate-200 hover:border-[#343B49] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </button>
          <span className="font-mono text-xs text-slate-400 px-2">Page {page}</span>
          <button
            type="button"
            onClick={() => {
              setPage((p) => p + 1);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#22262E] bg-[#14171C] px-3.5 text-xs font-medium text-slate-200 hover:border-[#343B49]"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1600px] px-6 py-8">
          <div className="h-8 w-48 rounded-lg skeleton-shimmer mb-6" />
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] rounded-xl skeleton-shimmer" />
            ))}
          </div>
        </div>
      }
    >
      <BrowseContent />
    </Suspense>
  );
}
