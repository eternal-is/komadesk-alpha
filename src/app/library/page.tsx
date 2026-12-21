"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Library as LibraryIcon,
  RefreshCw,
  Search,
  Play,
  Heart,
  Trash2,
  SlidersHorizontal,
  Globe,
} from "lucide-react";
import {
  READING_STATUSES,
  SOURCE_IDS,
  SOURCE_META,
  STATUS_LABELS,
  type ReadingStatus,
  type SourceId,
} from "@/lib/types";
import { MangaCover } from "@/components/MangaCover";
import { SourceBadge } from "@/components/SourceBadge";
import { useToast } from "@/components/ToastProvider";

interface LibraryEntry {
  id: number;
  mangaId: number;
  readingStatus: ReadingStatus;
  category: string;
  favorite: boolean;
  unreadCount: number;
  totalChapters: number;
  addedAt: string;
  lastReadAt: string | null;
  manga: {
    id: number;
    sourceId: SourceId;
    externalSlug: string;
    title: string;
    author: string;
    coverUrl: string;
    fallbackCover: string;
    status: string;
    format: string;
    latestChapterText: string;
  };
  lastProgress: {
    chapterExternalId: string;
    chapterLabel: string;
    pageIndex: number;
    totalPages: number;
  } | null;
}

export default function LibraryPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<string[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);

  const [statusTab, setStatusTab] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("last_read");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        status: statusTab,
        source: sourceFilter,
        category: categoryFilter,
        sort: sortBy,
        q: search,
      });
      const res = await fetch(`/api/library?${qs.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setItems(d.items ?? []);
        setStatusCounts(d.statusCounts ?? {});
        setCategories(d.categories ?? []);
        setTotalUnread(d.totalUnread ?? 0);
      }
    } catch {
      toast("Failed to load library", { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [statusTab, sourceFilter, categoryFilter, sortBy, search, toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadLibrary();
    }, 0);
    return () => clearTimeout(t);
  }, [loadLibrary]);

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await fetch("/api/library/refresh", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as {
          checked: number;
          updatedSeries: number;
          newChaptersTotal: number;
        };
        toast(
          data.newChaptersTotal > 0
            ? `Synced ${data.newChaptersTotal} new chapters`
            : "Library is up to date",
          {
            detail: `Checked ${data.checked} series across MH, MG & MK`,
            variant: data.newChaptersTotal > 0 ? "success" : "info",
          }
        );
        await loadLibrary();
      }
    } catch {
      toast("Update check failed", { variant: "error" });
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleStatusChange = async (entry: LibraryEntry, newStatus: ReadingStatus) => {
    try {
      const res = await fetch(`/api/library/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readingStatus: newStatus }),
      });
      if (res.ok) {
        toast(`Moved to ${STATUS_LABELS[newStatus]}`, {
          detail: entry.manga.title,
          variant: "success",
        });
        loadLibrary();
      }
    } catch {
      toast("Could not update status", { variant: "error" });
    }
  };

  const handleToggleFavorite = async (entry: LibraryEntry) => {
    try {
      const res = await fetch(`/api/library/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite: !entry.favorite }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((i) => (i.id === entry.id ? { ...i, favorite: !i.favorite } : i))
        );
      }
    } catch {
      // silent
    }
  };

  const handleRemove = async (entry: LibraryEntry) => {
    try {
      const res = await fetch(`/api/library/${entry.id}`, { method: "DELETE" });
      if (res.ok) {
        toast("Removed from library", { detail: entry.manga.title, variant: "info" });
        loadLibrary();
      }
    } catch {
      toast("Could not remove item", { variant: "error" });
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <LibraryIcon className="h-5 w-5 text-[#FF5722]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              My Library
            </h1>
            <span className="rounded-md border border-[#252A34] bg-[#14171C] px-2 py-0.5 font-mono text-xs text-slate-300">
              {statusCounts.all ?? 0} series
            </span>
            {totalUnread > 0 && (
              <span className="rounded-md bg-[#FF5722]/15 border border-[#FF5722]/30 px-2 py-0.5 font-mono text-xs font-semibold text-[#FF7A50]">
                {totalUnread} unread
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Your own bookshelf — only manga you save appear here, persisted in PostgreSQL across MangaHub, MangaGeko, and MangaKatana.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCheckUpdates}
            disabled={checkingUpdates}
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white hover:bg-[#FF6E40] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdates ? "animate-spin" : ""}`} />
            {checkingUpdates ? "Checking Live..." : "Check Updates"}
          </button>
          <Link
            href="/browse"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#22262E] bg-[#14171C] px-3.5 text-xs font-medium text-slate-200 hover:border-[#343B49] hover:text-white transition-colors whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            Add Series
          </Link>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-[#22262E] pb-3">
        {(["all", ...READING_STATUSES] as const).map((st) => {
          const active = statusTab === st;
          const label = st === "all" ? "All" : STATUS_LABELS[st];
          const count = statusCounts[st] ?? 0;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusTab(st)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? "bg-[#1E232C] text-white border border-[#343B49]"
                  : "text-slate-400 border border-transparent hover:bg-[#14171C] hover:text-slate-200"
              }`}
            >
              <span>{label}</span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                  active ? "bg-[#FF5722] text-white" : "bg-[#181C23] text-slate-500"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter library..."
              className="h-9 w-full rounded-xl border border-[#22262E] bg-[#13161B] pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#FF5722]/60 focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-[#22262E] bg-[#101216] p-1">
            <button
              type="button"
              onClick={() => setSourceFilter("all")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                sourceFilter === "all"
                  ? "bg-[#222731] text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              All
            </button>
            {SOURCE_IDS.map((sid) => (
              <button
                key={sid}
                type="button"
                onClick={() => setSourceFilter(sid)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  sourceFilter === sid
                    ? "bg-[#222731] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${SOURCE_META[sid].dotClass}`} />
                {SOURCE_META[sid].badgeCode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {categories.length > 1 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-9 rounded-xl border border-[#22262E] bg-[#13161B] px-3 text-xs text-slate-200 focus:border-[#FF5722]/60 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#22262E] bg-[#13161B] px-2.5 h-9">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort library"
              className="bg-transparent text-xs text-slate-200 focus:outline-none"
            >
              <option value="last_read" className="bg-[#14171C]">Last Read</option>
              <option value="unread" className="bg-[#14171C]">Most Unread</option>
              <option value="added" className="bg-[#14171C]">Recently Added</option>
              <option value="title" className="bg-[#14171C]">Title (A–Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Library Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-[2/3] rounded-xl skeleton-shimmer border border-[#1E222B]" />
              <div className="h-3.5 w-4/5 rounded skeleton-shimmer" />
              <div className="h-3 w-1/2 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2A2F3A] bg-[#111419] py-20 text-center px-4">
          <LibraryIcon className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
            Your library is empty
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Nothing is pre-loaded here. Bookmark any title from the live MangaHub, MangaGeko, or MangaKatana catalogs and it will be saved with its own reading status, progress, and unread count.
          </p>
          <Link
            href="/browse"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6E40]"
          >
            <Globe className="h-3.5 w-3.5" />
            Browse Sources
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
          {items.map((entry) => {
            const detailHref = `/manga/${entry.manga.sourceId}/${encodeURIComponent(entry.manga.externalSlug)}`;
            const resumeHref = entry.lastProgress
              ? `/read/${entry.manga.sourceId}/${encodeURIComponent(entry.manga.externalSlug)}/${encodeURIComponent(entry.lastProgress.chapterExternalId)}`
              : detailHref;

            return (
              <div key={entry.id} className="group flex flex-col gap-2 min-w-0">
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-[#22262E] bg-[#14171C] shadow-md shadow-black/30 transition-all duration-200 group-hover:border-[#3A4150] group-hover:-translate-y-0.5">
                  <Link href={detailHref} className="block h-full w-full">
                    <MangaCover
                      src={entry.manga.coverUrl}
                      fallbackSrc={entry.manga.fallbackCover}
                      sourceId={entry.manga.sourceId}
                      alt={entry.manga.title}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </Link>

                  <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />

                  {/* Source badge top-left */}
                  <div className="absolute left-2 top-2">
                    <SourceBadge
                      sourceId={entry.manga.sourceId}
                      compact
                      className="bg-[#0B0D10]/85"
                    />
                  </div>

                  {/* Unread pill top-right */}
                  {entry.unreadCount > 0 && (
                    <span
                      title={`${entry.unreadCount} unread chapters`}
                      className="absolute right-2 top-2 rounded-md bg-[#FF5722] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow"
                    >
                      {entry.unreadCount}
                    </span>
                  )}

                  {/* Subtle bottom action strip on hover */}
                  <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Link
                      href={resumeHref}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#FF5722]/95 px-2.5 text-[11px] font-semibold text-white shadow-lg hover:bg-[#FF6E40] backdrop-blur-md"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {entry.lastProgress ? entry.lastProgress.chapterLabel : "Open"}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(entry)}
                      title={entry.favorite ? "Unfavorite" : "Favorite"}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-md transition-colors ${
                        entry.favorite
                          ? "border-rose-500/50 bg-rose-500/85 text-white"
                          : "border-white/15 bg-[#0B0D10]/85 text-slate-300 hover:text-white"
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${entry.favorite ? "fill-current" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(entry)}
                      title="Remove from Library"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#0B0D10]/85 text-slate-300 hover:border-rose-500/50 hover:bg-rose-500/20 hover:text-rose-300 backdrop-blur-md transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="px-0.5 space-y-1 min-w-0">
                  <Link
                    href={detailHref}
                    className="block line-clamp-2 text-[13px] font-semibold leading-snug text-slate-100 hover:text-[#FF7A50] transition-colors"
                  >
                    {entry.manga.title}
                  </Link>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <select
                      value={entry.readingStatus}
                      onChange={(e) =>
                        handleStatusChange(entry, e.target.value as ReadingStatus)
                      }
                      aria-label={`Reading status for ${entry.manga.title}`}
                      className="bg-transparent text-slate-400 hover:text-slate-200 text-[11px] focus:outline-none cursor-pointer truncate max-w-[115px]"
                    >
                      {READING_STATUSES.map((st) => (
                        <option key={st} value={st} className="bg-[#14171C] text-slate-200">
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">
                      {entry.totalChapters > 0
                        ? `${entry.totalChapters - entry.unreadCount}/${entry.totalChapters}`
                        : entry.manga.latestChapterText}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
