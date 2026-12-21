"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { History as HistoryIcon, Play, Trash2, Compass } from "lucide-react";
import type { SourceId } from "@/lib/types";
import { MangaCover } from "@/components/MangaCover";
import { SourceBadge } from "@/components/SourceBadge";
import { useToast } from "@/components/ToastProvider";

interface HistoryEntry {
  id: number;
  chapterId: number;
  chapterExternalId: string;
  chapterLabel: string;
  chapterTitle: string;
  pageIndex: number;
  totalPages: number;
  readAt: string;
  mangaId: number;
  sourceId: SourceId;
  externalSlug: string;
  title: string;
  coverUrl: string;
  fallbackCover: string;
  format: string;
}

function getDayBucket(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDay) / 86400000);
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function HistoryPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/history?limit=120");
      if (res.ok) {
        const d = await res.json();
        setItems(d.items ?? []);
      }
    } catch {
      toast("Failed to load history", { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHistory();
    }, 0);
    return () => clearTimeout(t);
  }, [loadHistory]);

  const handleDeleteOne = async (id: number) => {
    try {
      const res = await fetch(`/api/history?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== id));
      }
    } catch {
      toast("Could not remove history entry", { variant: "error" });
    }
  };

  const handleClearAll = async () => {
    try {
      const res = await fetch("/api/history?clear=all", { method: "DELETE" });
      if (res.ok) {
        setItems([]);
        setConfirmClear(false);
        toast("Reading history cleared", { variant: "info" });
      }
    } catch {
      toast("Failed to clear history", { variant: "error" });
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>();
    for (const item of items) {
      const bucket = getDayBucket(item.readAt);
      const arr = map.get(bucket) ?? [];
      arr.push(item);
      map.set(bucket, arr);
    }
    return Array.from(map.entries());
  }, [items]);

  return (
    <div className="mx-auto max-w-[1100px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <HistoryIcon className="h-5 w-5 text-[#FF5722]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Reading History
            </h1>
            <span className="rounded-md border border-[#252A34] bg-[#14171C] px-2 py-0.5 font-mono text-xs text-slate-300">
              {items.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Jump straight back to the exact page you left off.
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-9 rounded-xl border border-[#252A34] bg-[#14171C] px-3 text-xs text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Confirm Clear All
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#252A34] bg-[#14171C] px-3.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-[78px] rounded-xl skeleton-shimmer" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2A2F3A] bg-[#111419] py-20 text-center px-4">
          <HistoryIcon className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
            No reading history yet
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Open any manga chapter to begin tracking your reading sessions automatically.
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF6E40]"
          >
            <Compass className="h-3.5 w-3.5" />
            Discover Manga
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([bucket, entries]) => (
            <section key={bucket} className="space-y-2.5">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-slate-500 px-1">
                {bucket}
              </h2>
              <div className="overflow-hidden rounded-2xl border border-[#22262E] bg-[#111419] divide-y divide-[#1C2029]">
                {entries.map((entry) => {
                  const pct = Math.min(
                    100,
                    Math.round(
                      ((entry.pageIndex + 1) / Math.max(1, entry.totalPages)) * 100
                    )
                  );
                  const timeStr = new Date(entry.readAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  const detailHref = `/manga/${entry.sourceId}/${encodeURIComponent(entry.externalSlug)}`;
                  const readHref = `/read/${entry.sourceId}/${encodeURIComponent(entry.externalSlug)}/${encodeURIComponent(entry.chapterExternalId)}`;

                  return (
                    <div
                      key={entry.id}
                      className="flex items-center gap-4 px-4 py-3 hover:bg-[#171B23] transition-colors"
                    >
                      <Link href={detailHref} className="shrink-0">
                        <MangaCover
                          src={entry.coverUrl}
                          fallbackSrc={entry.fallbackCover}
                          sourceId={entry.sourceId}
                          alt={entry.title}
                          className="h-16 w-11 rounded-lg border border-[#252A34]"
                        />
                      </Link>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <Link
                            href={detailHref}
                            className="truncate text-sm font-semibold text-slate-100 hover:text-[#FF7A50]"
                          >
                            {entry.title}
                          </Link>
                          <SourceBadge sourceId={entry.sourceId} compact />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-mono font-medium text-[#FF7A50]">
                            {entry.chapterLabel}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            Page {entry.pageIndex + 1} of {entry.totalPages} ({pct}%)
                          </span>
                          <span className="text-slate-600">•</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {timeStr}
                          </span>
                        </div>

                        <div className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-[#222732]">
                          <div
                            className="h-full rounded-full bg-[#FF5722]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={readHref}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#FF5722] px-3 text-xs font-semibold text-white hover:bg-[#FF6E40] transition-colors"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Resume
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDeleteOne(entry.id)}
                          title="Remove from history"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#252A34] bg-[#0D1014] text-slate-500 hover:border-rose-500/40 hover:text-rose-300 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
