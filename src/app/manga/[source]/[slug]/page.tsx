"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Play,
  BookmarkPlus,
  BookmarkCheck,
  RefreshCw,
  ExternalLink,
  ArrowDownUp,
  Check,
  CheckCheck,
  Search,
  Star,
  User,
  Layers,
  Shuffle,
  Loader2,
  X,
  EyeOff,
  ListChecks,
  Trash2,
} from "lucide-react";
import {
  READING_STATUSES,
  STATUS_LABELS,
  SOURCE_META,
  isValidSourceId,
  type NormalizedChapter,
  type NormalizedMangaDetail,
  type NormalizedMangaSummary,
  type ReadingStatus,
  type SourceId,
} from "@/lib/types";
import { MangaCover } from "@/components/MangaCover";
import { SourceBadge } from "@/components/SourceBadge";
import { SuggestedForYou } from "@/components/SuggestedForYou";
import { useToast } from "@/components/ToastProvider";

export default function MangaDetailPage() {
  const params = useParams<{ source: string; slug: string }>();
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

  const [detail, setDetail] = useState<NormalizedMangaDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [inLibrary, setInLibrary] = useState(false);
  const [readingStatus, setReadingStatus] = useState<ReadingStatus>("reading");
  const [savingLib, setSavingLib] = useState(false);

  const [descExpanded, setDescExpanded] = useState(false);
  const [chapterSearch, setChapterSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [markingBusy, setMarkingBusy] = useState(false);

  // Switch Source modal state
  const [altOpen, setAltOpen] = useState(false);
  const [altLoading, setAltLoading] = useState(false);
  const [alternatives, setAlternatives] = useState<NormalizedMangaSummary[]>([]);

  const loadDetail = useCallback(
    async (force = false) => {
      if (!slug) return;
      if (force) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/manga/${sourceId}/${encodeURIComponent(slug)}${force ? "?refresh=1" : ""}`
        );
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setError(errData.error || "Could not load series from source.");
          setDetail(null);
          return;
        }
        const data = (await res.json()) as { detail: NormalizedMangaDetail };
        setDetail(data.detail);
        setInLibrary(Boolean(data.detail.inLibrary));
        if (data.detail.readingStatus) {
          setReadingStatus(data.detail.readingStatus);
        }
        if (force) {
          toast("Chapters refreshed", {
            detail: `${data.detail.chapters.length} chapters available (${data.detail.liveFetchMode})`,
            variant: "success",
          });
        }
      } catch {
        setError("Network error while fetching series details.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sourceId, slug, toast]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDetail(false);
    }, 0);
    return () => clearTimeout(t);
  }, [loadDetail]);

  const handleSaveToLibrary = async (statusToSet: ReadingStatus = readingStatus) => {
    if (!detail || savingLib) return;
    setSavingLib(true);
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: detail.sourceId,
          externalSlug: detail.externalSlug,
          readingStatus: statusToSet,
          category:
            detail.format === "Manhwa" || detail.format === "Manhua"
              ? "Manhwa / Manhua"
              : detail.genres[0] || "Default",
          title: detail.title,
          coverUrl: detail.coverUrl,
          sourceUrl: detail.sourceUrl,
          author: detail.author,
          status: detail.status,
          format: detail.format,
          genres: detail.genres,
          latestChapterText: detail.latestChapterText,
          latestChapterNum: detail.latestChapterNum,
        }),
      });
      if (res.ok) {
        setInLibrary(true);
        setReadingStatus(statusToSet);
        toast(inLibrary ? `Status: ${STATUS_LABELS[statusToSet]}` : "Added to Library", {
          detail: detail.title,
          variant: "success",
        });
      }
    } catch {
      toast("Failed to update library", { variant: "error" });
    } finally {
      setSavingLib(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (!detail || savingLib) return;
    setSavingLib(true);
    try {
      const res = await fetch(
        `/api/library?source=${encodeURIComponent(detail.sourceId)}&slug=${encodeURIComponent(detail.externalSlug)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setInLibrary(false);
        toast("Removed from library", { detail: detail.title, variant: "info" });
      }
    } catch {
      toast("Failed to remove from library", { variant: "error" });
    } finally {
      setSavingLib(false);
    }
  };

  const handleMarkChapters = async (payload: {
    chapterExternalIds?: string[];
    markAll?: boolean;
    upToChapterNumber?: number;
    isRead: boolean;
  }) => {
    if (!detail || markingBusy) return;
    setMarkingBusy(true);
    try {
      const res = await fetch("/api/chapters/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: detail.sourceId,
          externalSlug: detail.externalSlug,
          ...payload,
        }),
      });
      if (res.ok) {
        setDetail((prev) => {
          if (!prev) return prev;
          const updated = prev.chapters.map((c) => {
            if (payload.markAll) return { ...c, isRead: payload.isRead };
            if (
              payload.upToChapterNumber !== undefined &&
              c.chapterNumber <= payload.upToChapterNumber
            ) {
              return { ...c, isRead: payload.isRead };
            }
            if (payload.chapterExternalIds?.includes(c.externalId)) {
              return { ...c, isRead: payload.isRead };
            }
            return c;
          });
          return {
            ...prev,
            chapters: updated,
            unreadCount: updated.filter((c) => !c.isRead).length,
          };
        });
        if (payload.markAll) {
          toast(payload.isRead ? "Marked all chapters read" : "Marked all chapters unread", {
            variant: "success",
          });
        } else if (payload.upToChapterNumber !== undefined) {
          toast(`Marked chapters ≤ ${payload.upToChapterNumber} as read`, {
            variant: "success",
          });
        }
      }
    } catch {
      toast("Failed to update read status", { variant: "error" });
    } finally {
      setMarkingBusy(false);
    }
  };

  const handleOpenAlternatives = async () => {
    setAltOpen(true);
    if (alternatives.length > 0) return;
    setAltLoading(true);
    try {
      const res = await fetch(
        `/api/manga/${sourceId}/${encodeURIComponent(slug)}?alternatives=1`
      );
      if (res.ok) {
        const d = (await res.json()) as { alternatives?: NormalizedMangaSummary[] };
        setAlternatives(d.alternatives ?? []);
      }
    } catch {
      // silent
    } finally {
      setAltLoading(false);
    }
  };

  // Smart primary CTA: resume in-progress chapter, or next unread after last read, or earliest chapter
  const resumeTarget = useMemo<{
    chapter: NormalizedChapter | null;
    label: string;
  }>(() => {
    if (!detail || detail.chapters.length === 0) {
      return { chapter: null, label: "No Chapters" };
    }
    const inProg = detail.chapters.find(
      (c) => typeof c.pageIndex === "number" && !c.completed && !c.isRead
    );
    if (inProg) {
      return {
        chapter: inProg,
        label: `Continue ${inProg.chapterLabel} (p. ${(inProg.pageIndex ?? 0) + 1})`,
      };
    }
    const ascList = [...detail.chapters].sort(
      (a, b) => a.chapterNumber - b.chapterNumber
    );
    const anyRead = ascList.some((c) => c.isRead);
    if (anyRead) {
      const nextUnread = ascList.find((c) => !c.isRead);
      if (nextUnread) {
        return { chapter: nextUnread, label: `Read Next: ${nextUnread.chapterLabel}` };
      }
      const latest = detail.chapters[0];
      return { chapter: latest, label: `Re-read ${latest.chapterLabel}` };
    }
    const first = ascList[0];
    return { chapter: first, label: `Start Reading ${first.chapterLabel}` };
  }, [detail]);

  const filteredChapters = useMemo(() => {
    if (!detail) return [];
    let list = [...detail.chapters];
    if (unreadOnly) list = list.filter((c) => !c.isRead);
    if (chapterSearch.trim()) {
      const q = chapterSearch.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.chapterLabel.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          String(c.chapterNumber).includes(q)
      );
    }
    list.sort((a, b) =>
      sortOrder === "desc"
        ? b.chapterNumber - a.chapterNumber
        : a.chapterNumber - b.chapterNumber
    );
    return list;
  }, [detail, unreadOnly, chapterSearch, sortOrder]);

  const readCount = useMemo(
    () => (detail ? detail.chapters.filter((c) => c.isRead).length : 0),
    [detail]
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="h-6 w-28 rounded skeleton-shimmer" />
        <div className="flex flex-col md:flex-row gap-8">
          <div className="aspect-[2/3] w-56 rounded-2xl skeleton-shimmer shrink-0" />
          <div className="flex-1 space-y-4">
            <div className="h-10 w-2/3 rounded-lg skeleton-shimmer" />
            <div className="h-4 w-1/3 rounded skeleton-shimmer" />
            <div className="h-24 w-full rounded-xl skeleton-shimmer" />
            <div className="flex gap-3">
              <div className="h-11 w-44 rounded-xl skeleton-shimmer" />
              <div className="h-11 w-36 rounded-xl skeleton-shimmer" />
            </div>
          </div>
        </div>
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-12 w-full rounded-xl skeleton-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center space-y-4">
        <SourceBadge sourceId={sourceId} />
        <h1 className="font-display text-2xl font-bold text-white">
          Unable to load series
        </h1>
        <p className="text-sm text-slate-400">
          {error || "The requested manga could not be retrieved from the source."}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#252A34] bg-[#14171C] px-4 text-xs font-medium text-slate-200 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Go Back
          </button>
          <button
            type="button"
            onClick={() => loadDetail(true)}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white hover:bg-[#FF6E40]"
          >
            <RefreshCw className="h-4 w-4" />
            Retry Live Fetch
          </button>
        </div>
      </div>
    );
  }

  const meta = SOURCE_META[detail.sourceId];

  return (
    <div className="relative min-h-screen pb-16">
      {/* Full-bleed blurred atmospheric cover backdrop */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden">
        <MangaCover
          src={detail.coverUrl}
          fallbackSrc={detail.fallbackCover}
          sourceId={detail.sourceId}
          alt=""
          priority
          className="h-full w-full scale-110 opacity-25 blur-3xl saturate-125"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D10]/45 via-[#0B0D10]/80 to-[#0B0D10]" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        {/* Back Breadcrumb */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span
              className={`rounded-md border px-2 py-0.5 ${
                detail.liveFetchMode === "live"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              {detail.liveFetchMode === "live" ? "LIVE SYNCED" : "INDEXED CACHE"}
            </span>
            <a
              href={detail.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-[#252A34] bg-[#14171C]/90 px-2.5 py-1 text-slate-300 hover:border-[#3A4150] hover:text-white transition-colors"
            >
              {meta.displayAlias}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Hero Metadata Layout */}
        <div className="flex flex-col md:flex-row items-start gap-7 lg:gap-10">
          {/* Sticky 2:3 Cover Poster */}
          <div className="w-48 sm:w-56 lg:w-64 shrink-0 space-y-3 mx-auto md:mx-0">
            <div className="aspect-[2/3] overflow-hidden rounded-2xl border border-white/15 bg-[#14171C] shadow-2xl shadow-black/80">
              <MangaCover
                src={detail.coverUrl}
                fallbackSrc={detail.fallbackCover}
                sourceId={detail.sourceId}
                alt={detail.title}
                priority
                className="h-full w-full"
              />
            </div>

            {/* Compact stats bar beneath cover */}
            <div className="grid grid-cols-3 divide-x divide-[#22262E] rounded-xl border border-[#22262E] bg-[#12151A]/90 py-2.5 text-center">
              <div>
                <p className="font-mono text-xs font-semibold text-white">
                  {detail.chapters.length}
                </p>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">
                  Chapters
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-semibold text-[#FF7A50]">
                  {readCount}
                </p>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">
                  Read
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-semibold text-amber-400 inline-flex items-center gap-0.5">
                  <Star className="h-3 w-3 fill-current" />
                  {detail.rating.toFixed(1)}
                </p>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">
                  Score
                </p>
              </div>
            </div>
          </div>

          {/* Series Information & CTAs */}
          <div className="flex-1 min-w-0 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <SourceBadge sourceId={detail.sourceId} />
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  detail.status === "Completed"
                    ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                    : detail.status === "Hiatus"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {detail.status}
              </span>
              <span className="rounded-md border border-[#2A2F3A] bg-[#14171C] px-2 py-0.5 text-[11px] text-slate-300">
                {detail.format}
              </span>
              {detail.year && (
                <span className="font-mono text-xs text-slate-400">{detail.year}</span>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                {detail.title}
              </h1>
              {detail.altTitles && (
                <p className="mt-1.5 line-clamp-1 text-xs text-slate-500">
                  {detail.altTitles}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-slate-500" />
                <span className="text-slate-500">Author:</span>
                <strong className="font-medium text-slate-100">{detail.author}</strong>
              </span>
              {detail.artist && detail.artist !== detail.author && (
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-slate-500" />
                  <span className="text-slate-500">Artist:</span>
                  <strong className="font-medium text-slate-100">{detail.artist}</strong>
                </span>
              )}
            </div>

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {resumeTarget.chapter ? (
                <Link
                  href={`/read/${detail.sourceId}/${encodeURIComponent(detail.externalSlug)}/${encodeURIComponent(resumeTarget.chapter.externalId)}`}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF5722] px-6 text-sm font-semibold text-white shadow-lg shadow-[#FF5722]/25 hover:bg-[#FF6E40] transition-all active:scale-[0.98]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {resumeTarget.label}
                </Link>
              ) : (
                <button
                  disabled
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#22262E] px-6 text-sm font-semibold text-slate-500 cursor-not-allowed"
                >
                  No Chapters Found
                </button>
              )}

              {inLibrary ? (
                <div className="inline-flex h-11 items-center overflow-hidden rounded-xl border border-[#FF5722]/40 bg-[#FF5722]/12">
                  <span className="flex items-center gap-1.5 pl-3.5 pr-1 text-xs font-semibold text-[#FF7A50]">
                    <BookmarkCheck className="h-4 w-4" />
                  </span>
                  <select
                    value={readingStatus}
                    disabled={savingLib}
                    onChange={(e) => handleSaveToLibrary(e.target.value as ReadingStatus)}
                    aria-label="Library reading status"
                    className="h-full bg-transparent pr-2 text-xs font-semibold text-white focus:outline-none cursor-pointer"
                  >
                    {READING_STATUSES.map((st) => (
                      <option key={st} value={st} className="bg-[#14171C] text-slate-100">
                        {STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleRemoveFromLibrary}
                    disabled={savingLib}
                    title="Remove from Library"
                    className="flex h-full items-center border-l border-[#FF5722]/25 px-2.5 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSaveToLibrary("reading")}
                  disabled={savingLib}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#2C323E] bg-[#161A21] px-4 text-sm font-medium text-slate-100 hover:border-[#FF5722]/60 hover:bg-[#1C212A] transition-colors disabled:opacity-60"
                >
                  {savingLib ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <BookmarkPlus className="h-4 w-4 text-[#FF7A50]" />
                  )}
                  Add to Library
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenAlternatives}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#252A34] bg-[#14171C] px-4 text-xs font-medium text-slate-200 hover:border-[#3A4150] hover:text-white transition-colors"
                title="Search this title on the other 2 manga sources"
              >
                <Shuffle className="h-3.5 w-3.5 text-sky-400" />
                Switch Source
              </button>

              <button
                type="button"
                onClick={() => loadDetail(true)}
                disabled={refreshing}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#252A34] bg-[#14171C] px-3.5 text-xs font-medium text-slate-300 hover:border-[#3A4150] hover:text-white transition-colors disabled:opacity-50"
                title="Sync latest chapters from live source"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-[#FF5722]" : ""}`} />
                {refreshing ? "Syncing..." : "Refresh"}
              </button>
            </div>

            {/* Synopsis */}
            <div className="space-y-2 pt-1">
              <p
                className={`text-sm leading-relaxed text-slate-300 max-w-3xl ${
                  descExpanded ? "" : "line-clamp-4"
                }`}
              >
                {detail.description || "No synopsis provided by the source."}
              </p>
              {detail.description && detail.description.length > 260 && (
                <button
                  type="button"
                  onClick={() => setDescExpanded((p) => !p)}
                  className="text-xs font-medium text-[#FF7A50] hover:text-[#FF5722]"
                >
                  {descExpanded ? "Show less" : "Read more"}
                </button>
              )}
            </div>

            {/* Genres */}
            {detail.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {detail.genres.map((g) => (
                  <Link
                    key={g}
                    href={`/browse?source=${detail.sourceId}&genre=${encodeURIComponent(g)}`}
                    className="rounded-lg border border-[#252A34] bg-[#14171C]/90 px-2.5 py-1 text-xs text-slate-300 hover:border-[#FF5722]/50 hover:text-white transition-colors"
                  >
                    {g}
                  </Link>
                ))}
              </div>
            )}

            {detail.liveMessage && (
              <p className="text-[11px] font-mono text-slate-500">{detail.liveMessage}</p>
            )}
          </div>
        </div>

        {/* Suggested for You — placed between the series details and the chapter list */}
        <SuggestedForYou
          sourceId={detail.sourceId}
          slug={detail.externalSlug}
          seriesTitle={detail.title}
        />

        {/* High-Density Chapter List Table */}
        <section className="rounded-2xl border border-[#22262E] bg-[#111419] overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#22262E] bg-[#14171C] px-4 sm:px-5 py-3.5">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-base font-semibold text-white">
                Chapters
              </h2>
              <span className="rounded-md bg-[#1F242E] px-2 py-0.5 font-mono text-xs text-slate-300">
                {filteredChapters.length} / {detail.chapters.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={chapterSearch}
                  onChange={(e) => setChapterSearch(e.target.value)}
                  placeholder="Filter ch. # or title..."
                  className="h-8 w-full rounded-lg border border-[#252A34] bg-[#0D1014] pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#FF5722]/60 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setUnreadOnly((p) => !p)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  unreadOnly
                    ? "border-[#FF5722]/50 bg-[#FF5722]/15 text-[#FF7A50]"
                    : "border-[#252A34] bg-[#0D1014] text-slate-400 hover:text-slate-100"
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                Unread
              </button>

              <button
                type="button"
                onClick={() => setSortOrder((s) => (s === "desc" ? "asc" : "desc"))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#0D1014] px-2.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                {sortOrder === "desc" ? "Newest" : "Oldest"}
              </button>

              <button
                type="button"
                disabled={markingBusy || detail.chapters.length === 0}
                onClick={() =>
                  handleMarkChapters({
                    markAll: true,
                    isRead: readCount < detail.chapters.length,
                  })
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#0D1014] px-2.5 text-xs font-medium text-slate-300 hover:border-[#3A4150] hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                {readCount < detail.chapters.length ? "Mark All Read" : "Mark All Unread"}
              </button>
            </div>
          </div>

          {/* Chapter Rows */}
          {filteredChapters.length === 0 ? (
            <div className="py-14 text-center text-xs text-slate-500">
              No chapters match your current filter.
            </div>
          ) : (
            <div className="divide-y divide-[#1B1F27] max-h-[680px] overflow-y-auto">
              {filteredChapters.map((ch) => {
                const isInProgress =
                  typeof ch.pageIndex === "number" &&
                  ch.totalPages &&
                  ch.totalPages > 0 &&
                  !ch.isRead;
                const readHref = `/read/${detail.sourceId}/${encodeURIComponent(detail.externalSlug)}/${encodeURIComponent(ch.externalId)}`;

                return (
                  <div
                    key={ch.externalId}
                    className={`group flex items-center gap-3 px-4 sm:px-5 py-2.5 transition-colors hover:bg-[#181C24] ${
                      ch.isRead ? "opacity-55 hover:opacity-90" : ""
                    }`}
                  >
                    {/* Read/Unread Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        handleMarkChapters({
                          chapterExternalIds: [ch.externalId],
                          isRead: !ch.isRead,
                        })
                      }
                      title={ch.isRead ? "Mark unread" : "Mark read"}
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        ch.isRead
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                          : "border-[#2A303C] bg-[#0D1014] text-transparent hover:border-[#FF5722]/60 hover:text-slate-400"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    {/* Clickable Chapter Link */}
                    <Link
                      href={readHref}
                      className="flex flex-1 items-center justify-between gap-4 min-w-0 py-0.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-20 sm:w-24 shrink-0 font-mono text-xs font-semibold ${
                            isInProgress
                              ? "text-[#FF7A50]"
                              : ch.isRead
                                ? "text-slate-400"
                                : "text-slate-100"
                          }`}
                        >
                          {ch.chapterLabel}
                        </span>
                        <span className="truncate text-[13px] text-slate-200 group-hover:text-white">
                          {ch.title && ch.title !== ch.chapterLabel ? ch.title : `Chapter ${ch.chapterNumber}`}
                        </span>
                        {isInProgress && (
                          <span className="hidden sm:inline-flex shrink-0 rounded bg-[#FF5722]/15 border border-[#FF5722]/30 px-1.5 py-0.5 font-mono text-[10px] text-[#FF7A50]">
                            p. {(ch.pageIndex ?? 0) + 1}/{ch.totalPages}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4 shrink-0 text-[11px] text-slate-500">
                        <span className="hidden md:inline truncate max-w-[140px]">
                          {ch.scanlator || meta.name}
                        </span>
                        <span className="w-24 text-right font-mono">
                          {ch.publishedText || "—"}
                        </span>
                      </div>
                    </Link>

                    {/* Quick action: Mark all previous chapters read */}
                    <button
                      type="button"
                      onClick={() =>
                        handleMarkChapters({
                          upToChapterNumber: ch.chapterNumber,
                          isRead: true,
                        })
                      }
                      title={`Mark ${ch.chapterLabel} and all previous as read`}
                      className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 opacity-0 group-hover:opacity-100 hover:bg-[#232834] hover:text-emerald-400 transition-all"
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Cross-Source Migration / Switch Source Modal */}
      {altOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setAltOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#2A2F3A] bg-[#12151B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#22262E] px-5 py-4">
              <div>
                <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Shuffle className="h-4 w-4 text-sky-400" />
                  Switch Source
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Matching &ldquo;{detail.title}&rdquo; on the other providers
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAltOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#1E232C] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-3">
              {altLoading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-2 text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin text-[#FF5722]" />
                  <p className="text-xs">Searching alternate sources live...</p>
                </div>
              ) : alternatives.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm text-slate-300">No direct matches found on other sources.</p>
                  <Link
                    href={`/browse?q=${encodeURIComponent(detail.title)}`}
                    onClick={() => setAltOpen(false)}
                    className="inline-block text-xs font-medium text-[#FF7A50] hover:underline"
                  >
                    Open full manual cross-source search →
                  </Link>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {alternatives.map((alt) => (
                    <Link
                      key={`${alt.sourceId}:${alt.externalSlug}`}
                      href={`/manga/${alt.sourceId}/${encodeURIComponent(alt.externalSlug)}`}
                      onClick={() => setAltOpen(false)}
                      className="flex items-center gap-3 rounded-xl border border-transparent p-2.5 hover:border-[#2A303C] hover:bg-[#191D26] transition-colors"
                    >
                      <MangaCover
                        src={alt.coverUrl}
                        fallbackSrc={alt.fallbackCover}
                        sourceId={alt.sourceId}
                        alt={alt.title}
                        className="h-14 w-10 rounded-lg shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-100">
                          {alt.title}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                          <SourceBadge sourceId={alt.sourceId} compact />
                          <span className="font-mono text-slate-300">
                            {alt.latestChapterText}
                          </span>
                          <span>•</span>
                          <span>{alt.format}</span>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[#FF7A50] shrink-0">
                        Open →
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
