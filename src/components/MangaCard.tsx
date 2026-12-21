"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import type { NormalizedMangaSummary } from "@/lib/types";
import { MangaCover } from "./MangaCover";
import { SourceBadge } from "./SourceBadge";
import { useToast } from "./ToastProvider";

interface MangaCardProps {
  item: NormalizedMangaSummary;
  onLibraryChange?: (slug: string, sourceId: string, inLibrary: boolean) => void;
  showSource?: boolean;
  priority?: boolean;
}

export function MangaCard({
  item,
  onLibraryChange,
  showSource = true,
  priority = false,
}: MangaCardProps) {
  const { toast } = useToast();
  const [inLibrary, setInLibrary] = useState(Boolean(item.inLibrary));
  const [saving, setSaving] = useState(false);

  const href = `/manga/${item.sourceId}/${encodeURIComponent(item.externalSlug)}`;

  const handleToggleLibrary = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (saving) return;
    setSaving(true);
    try {
      if (inLibrary) {
        const res = await fetch(
          `/api/library?source=${encodeURIComponent(item.sourceId)}&slug=${encodeURIComponent(item.externalSlug)}`,
          { method: "DELETE" }
        );
        if (res.ok) {
          setInLibrary(false);
          onLibraryChange?.(item.externalSlug, item.sourceId, false);
          toast(`Removed from library`, { detail: item.title, variant: "info" });
        }
      } else {
        const res = await fetch("/api/library", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId: item.sourceId,
            externalSlug: item.externalSlug,
            readingStatus: "reading",
            category: item.format === "Manhwa" || item.format === "Manhua" ? "Manhwa / Manhua" : "Default",
            title: item.title,
            coverUrl: item.coverUrl,
            sourceUrl: item.sourceUrl,
            author: item.author,
            status: item.status,
            format: item.format,
            genres: item.genres,
            latestChapterText: item.latestChapterText,
            latestChapterNum: item.latestChapterNum,
          }),
        });
        if (res.ok) {
          setInLibrary(true);
          onLibraryChange?.(item.externalSlug, item.sourceId, true);
          toast(`Added to library`, { detail: item.title, variant: "success" });
        }
      }
    } catch {
      toast("Could not update library", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Link
      href={href}
      className="group flex flex-col gap-2 min-w-0 focus:outline-none"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#22262E] bg-[#14171C] shadow-md shadow-black/30 transition-all duration-200 group-hover:border-[#3A4150] group-hover:-translate-y-0.5 group-hover:shadow-xl group-hover:shadow-black/50 group-focus-visible:ring-2 group-focus-visible:ring-[#FF5722]">
        <MangaCover
          src={item.coverUrl}
          fallbackSrc={item.fallbackCover}
          sourceId={item.sourceId}
          alt={item.title}
          priority={priority}
          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Subtle top gradient only for corner badges */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />

        {showSource && (
          <div className="absolute left-2 top-2">
            <SourceBadge sourceId={item.sourceId} compact className="bg-[#0B0D10]/80" />
          </div>
        )}

        {/* Unread count pill when in library with unread chapters */}
        {inLibrary && typeof item.unreadCount === "number" && item.unreadCount > 0 ? (
          <span className="absolute right-2 top-2 rounded-md bg-[#FF5722] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm shadow-black/50">
            {item.unreadCount}
          </span>
        ) : (
          <button
            type="button"
            onClick={handleToggleLibrary}
            aria-label={inLibrary ? "Remove from library" : "Add to library"}
            title={inLibrary ? "In Library (click to remove)" : "Quick add to Library"}
            className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-lg border backdrop-blur-md transition-all ${
              inLibrary
                ? "border-[#FF5722]/50 bg-[#FF5722]/90 text-white opacity-100"
                : "border-white/15 bg-[#0B0D10]/75 text-slate-200 opacity-0 group-hover:opacity-100 hover:border-[#FF5722]/60 hover:bg-[#FF5722] hover:text-white"
            }`}
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : inLibrary ? (
              <BookmarkCheck className="h-3.5 w-3.5" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Clean typography strictly below the poster — zero clutter */}
      <div className="px-0.5 min-w-0">
        <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-100 group-hover:text-white transition-colors">
          {item.title}
        </h3>
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 min-w-0">
          <span className="font-mono text-slate-300 truncate">
            {item.latestChapterText || "Ongoing"}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-500 shrink-0">
            {item.format || "Manga"}
          </span>
        </div>
      </div>
    </Link>
  );
}
