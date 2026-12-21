"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, RefreshCw, Play, Check, EyeOff, Globe } from "lucide-react";
import type { SourceId } from "@/lib/types";
import { MangaCover } from "@/components/MangaCover";
import { SourceBadge } from "@/components/SourceBadge";
import { useToast } from "@/components/ToastProvider";

interface UpdateItem {
  chapterId: number;
  chapterExternalId: string;
  chapterNumber: number;
  chapterLabel: string;
  chapterTitle: string;
  scanlator: string;
  publishedText: string;
  publishedAt: string;
  isRead: boolean;
  mangaId: number;
  sourceId: SourceId;
  externalSlug: string;
  title: string;
  coverUrl: string;
  fallbackCover: string;
  readingStatus: string;
}

export default function UpdatesPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<UpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const loadUpdates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/updates?limit=80${unreadOnly ? "&unread=1" : ""}`);
      if (res.ok) {
        const d = await res.json();
        setItems(d.items ?? []);
      }
    } catch {
      toast("Failed to load updates", { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadUpdates();
    }, 0);
    return () => clearTimeout(t);
  }, [loadUpdates]);

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/library/refresh", { method: "POST" });
      if (res.ok) {
        const d = (await res.json()) as {
          checked: number;
          newChaptersTotal: number;
        };
        toast(
          d.newChaptersTotal > 0
            ? `${d.newChaptersTotal} new chapters synced!`
            : "All library series are up to date",
          {
            detail: `Checked ${d.checked} series across MangaHub, MangaGeko & MangaKatana`,
            variant: d.newChaptersTotal > 0 ? "success" : "info",
          }
        );
        await loadUpdates();
      }
    } catch {
      toast("Live sync failed", { variant: "error" });
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleRead = async (u: UpdateItem) => {
    try {
      const res = await fetch("/api/chapters/mark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId: u.sourceId,
          externalSlug: u.externalSlug,
          chapterExternalIds: [u.chapterExternalId],
          isRead: !u.isRead,
        }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev
            .map((row) =>
              row.chapterId === u.chapterId ? { ...row, isRead: !row.isRead } : row
            )
            .filter((row) => (unreadOnly ? !row.isRead : true))
        );
      }
    } catch {
      toast("Failed to update chapter state", { variant: "error" });
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-[#FF5722]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Chapter Updates
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Latest releases tracked across your saved MangaHub, MangaGeko, and MangaKatana library.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly((p) => !p)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              unreadOnly
                ? "border-[#FF5722]/50 bg-[#FF5722]/15 text-[#FF7A50]"
                : "border-[#22262E] bg-[#14171C] text-slate-300 hover:text-white"
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            Unread Only
          </button>

          <button
            type="button"
            onClick={handleSyncAll}
            disabled={syncing}
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white hover:bg-[#FF6E40] transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing Live..." : "Check Updates"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-[72px] rounded-xl skeleton-shimmer" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2A2F3A] bg-[#111419] py-20 text-center px-4">
          <Bell className="mx-auto h-10 w-10 text-slate-600" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-200">
            {unreadOnly ? "All caught up!" : "No chapter updates yet"}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {unreadOnly
              ? "Every tracked chapter in your library has been read."
              : "Bookmark series from Browse Sources and run Check Updates."}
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
        <div className="overflow-hidden rounded-2xl border border-[#22262E] bg-[#111419] divide-y divide-[#1C2029]">
          {items.map((u) => {
            const detailHref = `/manga/${u.sourceId}/${encodeURIComponent(u.externalSlug)}`;
            const readHref = `/read/${u.sourceId}/${encodeURIComponent(u.externalSlug)}/${encodeURIComponent(u.chapterExternalId)}`;
            return (
              <div
                key={u.chapterId}
                className={`flex items-center gap-3.5 px-4 py-3 hover:bg-[#171B23] transition-colors ${
                  u.isRead ? "opacity-55 hover:opacity-90" : ""
                }`}
              >
                <Link href={detailHref} className="shrink-0">
                  <MangaCover
                    src={u.coverUrl}
                    fallbackSrc={u.fallbackCover}
                    sourceId={u.sourceId}
                    alt={u.title}
                    className="h-14 w-10 rounded-lg border border-[#252A34]"
                  />
                </Link>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link
                      href={detailHref}
                      className="truncate text-sm font-semibold text-slate-100 hover:text-[#FF7A50]"
                    >
                      {u.title}
                    </Link>
                    <SourceBadge sourceId={u.sourceId} compact className="shrink-0" />
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-slate-200">
                      {u.chapterLabel}
                    </span>
                    {u.chapterTitle && u.chapterTitle !== u.chapterLabel && (
                      <span className="truncate text-slate-400">— {u.chapterTitle}</span>
                    )}
                    <span className="text-slate-600 hidden sm:inline">•</span>
                    <span className="hidden sm:inline font-mono text-[11px] text-slate-500">
                      {u.publishedText || "Synced"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleRead(u)}
                    title={u.isRead ? "Mark unread" : "Mark read"}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                      u.isRead
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                        : "border-[#252A34] bg-[#0D1014] text-slate-400 hover:border-emerald-500/40 hover:text-emerald-400"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <Link
                    href={readHref}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1F242E] px-3 text-xs font-semibold text-slate-100 hover:bg-[#FF5722] hover:text-white transition-colors"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Read
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
