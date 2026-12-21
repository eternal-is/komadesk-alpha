"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Flame,
  CalendarDays,
  CalendarRange,
  Trophy,
  RefreshCw,
  Play,
  Info,
  Crown,
  Medal,
  Activity,
  Layers,
  Clock3,
} from "lucide-react";
import {
  SOURCE_IDS,
  SOURCE_META,
  isValidSourceId,
  type NormalizedMangaSummary,
  type SourceId,
} from "@/lib/types";
import { MangaCover } from "@/components/MangaCover";
import { MangaCard } from "@/components/MangaCard";
import { SourceBadge } from "@/components/SourceBadge";

type FeaturedRange = "today" | "month" | "year" | "all";

interface FeaturedEntry {
  rank: number;
  score: number;
  reason: string;
  ageMinutes: number | null;
  ageLabel: string;
  popularRank: number;
  latestRank: number;
  manga: NormalizedMangaSummary;
}

interface FeaturedPayload {
  range: FeaturedRange;
  entries: FeaturedEntry[];
  stats: {
    candidates: number;
    liveSources: string[];
    cachedSources: string[];
    generatedAt: string;
    ageMs: number;
    perSource: Record<string, number>;
  };
}

const RANGES: Array<{
  id: FeaturedRange;
  label: string;
  short: string;
  icon: typeof Flame;
  blurb: string;
}> = [
  {
    id: "today",
    label: "Trending Today",
    short: "Today",
    icon: Flame,
    blurb: "Series that dropped new chapters in the last 24 hours, ranked by release velocity.",
  },
  {
    id: "month",
    label: "This Month",
    short: "Month",
    icon: CalendarDays,
    blurb: "The hottest titles of the last 31 days, blending provider popularity with update cadence.",
  },
  {
    id: "year",
    label: "This Year",
    short: "Year",
    icon: CalendarRange,
    blurb: "Standouts from the past 12 months across MangaHub, MangaGeko and MangaKatana.",
  },
  {
    id: "all",
    label: "All Time",
    short: "All Time",
    icon: Trophy,
    blurb: "The definitive hall of fame — lifetime popularity, rating and chapter depth.",
  },
];

const MEDALS: Record<number, { color: string; ring: string; icon: typeof Crown }> = {
  1: { color: "#FBBF24", ring: "border-[#FBBF24]/50", icon: Crown },
  2: { color: "#CBD5E1", ring: "border-slate-300/40", icon: Medal },
  3: { color: "#D97706", ring: "border-[#D97706]/45", icon: Medal },
};

function FeaturedContent() {
  const router = useRouter();
  const sp = useSearchParams();
  return <FeaturedInner key={sp.toString()} initialRange={sp} router={router} />;
}

function FeaturedInner({
  initialRange,
  router,
}: {
  initialRange: ReturnType<typeof useSearchParams>;
  router: ReturnType<typeof useRouter>;
}) {
  const rawRange = (initialRange.get("range") || "today").toLowerCase();
  const initial: FeaturedRange = (["today", "month", "year", "all"] as string[]).includes(rawRange)
    ? (rawRange as FeaturedRange)
    : "today";

  const [range, setRange] = useState<FeaturedRange>(initial);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [data, setData] = useState<FeaturedPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  const load = useCallback(
    async (r: FeaturedRange, force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(
          `/api/featured?range=${r}${force ? "&refresh=1" : ""}&source=all`
        );
        if (res.ok) {
          const payload = (await res.json()) as FeaturedPayload;
          setData(payload);
        }
      } catch {
        setData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void load(range, false);
    }, 0);
    return () => clearTimeout(t);
  }, [range, load]);

  // Keep the "snapshot age" label honest without hammering the API
  useEffect(() => {
    const t = setTimeout(() => setNowMs(Date.now()), 0);
    const i = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, []);

  const handleRange = (r: FeaturedRange) => {
    setRange(r);
    router.replace(`/featured?range=${r}`, { scroll: false });
  };

  const entries = (data?.entries ?? []).filter(
    (e) => sourceFilter === "all" || e.manga.sourceId === sourceFilter
  );
  const podium = entries.slice(0, 3);
  const rest = entries.slice(3);
  const activeMeta = RANGES.find((r) => r.id === range) ?? RANGES[0];
  const ActiveIcon = activeMeta.icon;

  const ageLabel = useMemo(() => {
    if (!data?.stats.generatedAt) return "—";
    const generated = Date.parse(data.stats.generatedAt);
    if (Number.isNaN(generated)) return "—";
    const base =
      nowMs > 0 ? nowMs : generated + (data.stats.ageMs || 0);
    const mins = Math.max(0, Math.round((base - generated) / 60000));
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    return `${Math.round(mins / 60)}h ago`;
  }, [data, nowMs]);

  return (
    <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-6 space-y-7">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF5722]/15 border border-[#FF5722]/30">
              <ActiveIcon className="h-4 w-4 text-[#FF5722]" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Featured
            </h1>
            <span className="rounded-md border border-[#252A34] bg-[#14171C] px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {activeMeta.label}
            </span>
          </div>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-400">
            {activeMeta.blurb}
          </p>
        </div>

        <button
          type="button"
          onClick={() => load(range, true)}
          disabled={refreshing || loading}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white shadow-lg shadow-[#FF5722]/20 hover:bg-[#FF6E40] transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Re-ranking Live..." : "Refresh Rankings"}
        </button>
      </div>

      {/* Range tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-[#22262E] bg-[#101216] p-1 w-fit max-w-full">
          {RANGES.map((r) => {
            const Icon = r.icon;
            const active = range === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => handleRange(r.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#FF5722] text-white shadow-sm shadow-black/30"
                    : "text-slate-400 hover:bg-[#181C23] hover:text-slate-100"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "" : "text-slate-500"}`} />
                {r.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-xl border border-[#22262E] bg-[#101216] p-1 w-fit max-w-full">
          <button
            type="button"
            onClick={() => setSourceFilter("all")}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              sourceFilter === "all"
                ? "bg-[#222731] text-white"
                : "text-slate-400 hover:text-slate-100"
            }`}
          >
            All Sources
          </button>
          {SOURCE_IDS.map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => setSourceFilter(sid)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                sourceFilter === sid
                  ? "bg-[#222731] text-white"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${SOURCE_META[sid].dotClass}`} />
              {SOURCE_META[sid].name}
              {data?.stats.perSource?.[sid] ? (
                <span className="font-mono text-[9px] text-slate-500">
                  {data.stats.perSource[sid]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Signal strip */}
      {data && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#22262E] bg-[#13161B] px-2.5 py-1 font-mono text-slate-300">
            <Layers className="h-3 w-3 text-slate-500" />
            {data.stats.candidates} titles tracked
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#22262E] bg-[#13161B] px-2.5 py-1 font-mono text-slate-300">
            <Clock3 className="h-3 w-3 text-slate-500" />
            Snapshot {ageLabel}
          </span>
          {data.stats.liveSources.map((s) =>
            isValidSourceId(s) ? (
              <span
                key={s}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-2.5 py-1 font-mono text-emerald-400"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${SOURCE_META[s].dotClass}`} />
                {SOURCE_META[s].badgeCode} LIVE
              </span>
            ) : null
          )}
          {data.stats.cachedSources.map((s) =>
            isValidSourceId(s) ? (
              <span
                key={s}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/8 px-2.5 py-1 font-mono text-amber-300"
                title="Indexed archive (live edge gated)"
              >
                <Activity className="h-3 w-3" />
                {SOURCE_META[s].badgeCode} ARCHIVE
              </span>
            ) : null
          )}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-[210px] rounded-2xl skeleton-shimmer" />
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-5">
            {Array.from({ length: 14 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="aspect-[2/3] rounded-xl skeleton-shimmer" />
                <div className="h-3 w-4/5 rounded skeleton-shimmer" />
              </div>
            ))}
          </div>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2A2F3A] bg-[#111419] px-4 py-20 text-center">
          <ActiveIcon className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
            {range === "today"
              ? "Nothing crossed the wire in the last 24 hours"
              : "No rankings available for this filter"}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
            {range === "today"
              ? "Try This Month or All Time, or force a fresh live re-rank across all three providers."
              : "Switch back to All Sources or refresh the rankings."}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {range === "today" && (
              <button
                type="button"
                onClick={() => handleRange("month")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6E40]"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                View This Month
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSourceFilter("all");
                load(range, true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[#2A2F3A] bg-[#14171C] px-4 py-2 text-xs font-medium text-slate-200 hover:border-[#3A4150] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-rank Live
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Top 3 podium */}
          {podium.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#FBBF24]" />
                <h2 className="font-display text-base font-semibold tracking-tight text-white">
                  Top of the Board
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {podium.map((entry) => {
                  const medal = MEDALS[entry.rank] ?? MEDALS[3];
                  const MedalIcon = medal.icon;
                  const m = entry.manga;
                  const detailHref = `/manga/${m.sourceId}/${encodeURIComponent(m.externalSlug)}`;
                  return (
                    <div
                      key={`${m.sourceId}:${m.externalSlug}`}
                      className={`group relative overflow-hidden rounded-2xl border bg-[#12151B] ${medal.ring}`}
                    >
                      {/* soft cover glow */}
                      <div className="pointer-events-none absolute inset-0 opacity-25">
                        <MangaCover
                          src={m.coverUrl}
                          fallbackSrc={m.fallbackCover}
                          sourceId={m.sourceId}
                          alt=""
                          className="h-full w-full scale-110 blur-2xl"
                        />
                      </div>
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#12151B]/85 via-[#12151B]/92 to-[#0B0D10]" />

                      <div className="relative z-10 flex gap-4 p-4">
                        <Link
                          href={detailHref}
                          className="relative shrink-0 w-[104px] overflow-hidden rounded-xl border border-white/12 shadow-xl shadow-black/60 transition-transform duration-300 group-hover:scale-[1.03]"
                        >
                          <MangaCover
                            src={m.coverUrl}
                            fallbackSrc={m.fallbackCover}
                            sourceId={m.sourceId}
                            alt={m.title}
                            priority
                            className="aspect-[2/3] w-full"
                          />
                          <span
                            className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-lg font-mono text-[11px] font-bold text-[#0B0D10] shadow"
                            style={{ backgroundColor: medal.color }}
                          >
                            {entry.rank}
                          </span>
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <div className="flex items-center gap-2">
                            <MedalIcon
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: medal.color }}
                            />
                            <SourceBadge sourceId={m.sourceId} compact />
                            <span className="ml-auto font-mono text-[10px] text-slate-400">
                              {entry.ageLabel}
                            </span>
                          </div>

                          <Link
                            href={detailHref}
                            className="line-clamp-2 font-display text-[15px] font-bold leading-snug text-white hover:text-[#FF7A50] transition-colors"
                          >
                            {m.title}
                          </Link>

                          <p className="line-clamp-1 text-[11px] font-medium text-[#FF7A50]/90">
                            {entry.reason}
                          </p>

                          <div className="flex flex-wrap items-center gap-1">
                            {m.genres.slice(0, 3).map((g) => (
                              <span
                                key={g}
                                className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300"
                              >
                                {g}
                              </span>
                            ))}
                            <span className="font-mono text-[10px] text-slate-400">
                              ★{(m.rating || 0).toFixed(1)}
                            </span>
                          </div>

                          <div className="mt-auto space-y-1.5">
                            <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                              <span>Match strength</span>
                              <span style={{ color: medal.color }}>{entry.score}%</span>
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.max(4, entry.score)}%`,
                                  backgroundColor: medal.color,
                                }}
                              />
                            </div>
                            <div className="flex items-center gap-2 pt-0.5">
                              <Link
                                href={detailHref}
                                className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#FF5722] px-2.5 text-[11px] font-semibold text-white hover:bg-[#FF6E40] transition-colors"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Read
                              </Link>
                              <Link
                                href={detailHref}
                                className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 text-[11px] font-medium text-slate-200 hover:bg-white/10 transition-colors"
                              >
                                <Info className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Remaining ranked board */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold tracking-tight text-white">
                {activeMeta.label} Board
              </h2>
              <span className="font-mono text-[11px] text-slate-500">
                {entries.length} ranked · showing {podium.length + 1}–{entries.length}
              </span>
            </div>

            {rest.length === 0 ? (
              <p className="rounded-xl border border-[#22262E] bg-[#111419] px-4 py-6 text-center text-xs text-slate-500">
                Only the top {podium.length} qualified for this window. Widen the range for a deeper board.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 lg:gap-5">
                {rest.map((entry) => (
                  <div key={`${entry.manga.sourceId}:${entry.manga.externalSlug}`} className="relative">
                    <span className="absolute -left-1.5 -top-1.5 z-10 flex h-6 min-w-6 items-center justify-center rounded-lg border border-[#2A2F3A] bg-[#0B0D10]/95 px-1 font-mono text-[10px] font-bold text-slate-200 shadow">
                      {entry.rank}
                    </span>
                    <MangaCard item={entry.manga} showSource priority={entry.rank <= 10} />
                    <p
                      className="mt-1 line-clamp-1 px-0.5 text-[10.5px] font-medium text-[#FF7A50]/80"
                      title={entry.reason}
                    >
                      {entry.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function FeaturedPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1600px] px-6 py-8 space-y-5">
          <div className="h-8 w-40 rounded-lg skeleton-shimmer" />
          <div className="h-10 w-full max-w-lg rounded-xl skeleton-shimmer" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-[210px] rounded-2xl skeleton-shimmer" />
            ))}
          </div>
        </div>
      }
    >
      <FeaturedContent />
    </Suspense>
  );
}
