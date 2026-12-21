"use client";

import { useState } from "react";
import { isValidSourceId, toProxiedImageUrl, type SourceId } from "@/lib/types";

interface MangaCoverProps {
  src: string;
  fallbackSrc?: string;
  sourceId: string;
  alt: string;
  className?: string;
  priority?: boolean;
}

function CoverImg({
  resolved,
  fallbackSrc,
  alt,
  priority,
}: {
  resolved: string;
  fallbackSrc: string;
  alt: string;
  priority: boolean;
}) {
  const [useFallback, setUseFallback] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const imgSrc = useFallback ? fallbackSrc : resolved;

  return (
    <>
      {!loaded && <div className="absolute inset-0 skeleton-shimmer" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imgSrc}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!useFallback && resolved !== fallbackSrc) {
            setUseFallback(true);
          } else {
            setLoaded(true);
          }
        }}
        className={`h-full w-full object-cover transition-all duration-300 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </>
  );
}

export function MangaCover({
  src,
  fallbackSrc = "/images/cover-kurogane.png",
  sourceId,
  alt,
  className = "",
  priority = false,
}: MangaCoverProps) {
  const sid: SourceId = isValidSourceId(sourceId) ? sourceId : "mangakatana";
  const resolved = toProxiedImageUrl(src, sid);

  return (
    <div className={`relative overflow-hidden bg-[#14171C] ${className}`}>
      <CoverImg
        key={resolved}
        resolved={resolved}
        fallbackSrc={fallbackSrc}
        alt={alt}
        priority={priority}
      />
    </div>
  );
}
