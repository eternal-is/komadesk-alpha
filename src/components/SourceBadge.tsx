"use client";

import { SOURCE_META, isValidSourceId, type SourceId } from "@/lib/types";

interface SourceBadgeProps {
  sourceId: string;
  compact?: boolean;
  className?: string;
}

export function SourceBadge({ sourceId, compact = false, className = "" }: SourceBadgeProps) {
  const sid: SourceId = isValidSourceId(sourceId) ? sourceId : "mangakatana";
  const meta = SOURCE_META[sid];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-mono uppercase tracking-wider select-none backdrop-blur-md ${
        compact ? "px-1.5 py-0.5 text-[10px] font-semibold" : "px-2 py-0.5 text-[11px] font-medium"
      } ${meta.badgeClass} ${className}`}
      title={`${meta.name} (${meta.displayAlias})`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {compact ? meta.badgeCode : meta.name}
    </span>
  );
}
