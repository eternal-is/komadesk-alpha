"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, RefreshCw, ChevronLeft, ChevronRight, UserRound, Loader2 } from "lucide-react";
import type { NormalizedMangaSummary, SourceId } from "@/lib/types";
import { MangaCover } from "./MangaCover";
import { SourceBadge } from "./SourceBadge";

interface SuggestedEntry {
  score: number;
  reason: string;
  matchedGenres: string[];
  manga: NormalizedMangaSummary;
}

interface SuggestedForYouProps {
  sourceId: SourceId;
  slug: string;
  seriesTitle: string;
}

export function SuggestedForYou({ sourceId, slug, seriesTitle }: SuggestedForYouProps) {
  const [items, setItems] = useState<SuggestedEntry[]>([]);
  const [personalized, setPersonalized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetch(
          `/api/manga/${encodeURIComponent(sourceId)}/${encodeURIComponent(slug)}/suggested?limit=10${force ? "&refresh=1" : ""}`
        );
        if (res.ok) {
          const d = (await res.json()) as {
            items: SuggestedEntry[];
            personalized: boolean;
          };
          setItems(d.items ?? []);
          setPersonalized(Boolean(d.personalized));
        }
      } catch {
        // silent — the rail is additive, never blocking
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sourceId, slug]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void load(false);
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const scrollRail = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.min(680, el.clientWidth * 0.85), behavior: "smooth" });
  };

  if (loading) {
    return (
      <section className="space-y-3">
        <div className="h-5 w-52 rounded skeleton-shimmer" />
        <div className="flex gap-3.5 overflow-hidden">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="w-[148px] shrink-0 space-y-2">
              <div className="aspect-[2/3] w-full rounded-xl skeleton-shimmer" />
              <div className="h-3 w-4/5 rounded skeleton-shimmer" />
              <div className="h-3 w-3/5 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (items.length === 0) return null;

  return (
    <section className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="h-4 w-4 shrink-0 text-[#FF5722]" />
          <h2 className="font-display text-base font-semibold tracking-tight text-white shrink-0">
            Suggested for You
          </h2>
          {personalized ? (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300 shrink-0"
              title="Ranked using the genres and formats you saved in your Library"
            >
              <UserRound className="h-3 w-3" />
              Personalized
            </span>
          ) : (
            <span className="hidden sm:inline truncate text-[11px] text-slate-500">
              Matched to <span className="text-slate-300">{seriesTitle}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-white transition-colors disabled:opacity-50"
            title="Re-rank suggestions"
            aria-label="Refresh suggestions"
          >
            {refreshing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5722]" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => scrollRail(-1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-white transition-colors"
            aria-label="Scroll suggestions left"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollRail(1)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#22262E] bg-[#13161B] text-slate-400 hover:border-[#343B49] hover:text-white transition-colors"
            aria-label="Scroll suggestions right"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={railRef}
        className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar scroll-smooth"
      >
        {items.map((entry) => {
          const m = entry.manga;
          const href = `/manga/${m.sourceId}/${encodeURIComponent(m.externalSlug)}`;
          return (
            <Link
              key={`${m.sourceId}:${m.externalSlug}`}
              href={href}
              className="group w-[148px] shrink-0 flex flex-col gap-2 min-w-0"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#22262E] bg-[#14171C] transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-[#3A4150] group-hover:shadow-lg group-hover:shadow-black/50">
                <MangaCover
                  src={m.coverUrl}
                  fallbackSrc={m.fallbackCover}
                  sourceId={m.sourceId}
                  alt={m.title}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]"
                />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/70 via-black/20 to-transparent" />
                <div className="absolute left-1.5 top-1.5">
                  <SourceBadge sourceId={m.sourceId} compact className="bg-[#0B0D10]/85" />
                </div>
                {/* Match strength bar */}
                <div className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-black/55">
                  <div
                    className="h-full rounded-full bg-[#FF5722]"
                    style={{ width: `${Math.max(6, Math.min(100, entry.score))}%` }}
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-1">
                <h3 className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-slate-100 transition-colors group-hover:text-white">
                  {m.title}
                </h3>
                <p
                  className="line-clamp-2 text-[10.5px] leading-tight text-[#FF7A50]/85"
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
  );
}
