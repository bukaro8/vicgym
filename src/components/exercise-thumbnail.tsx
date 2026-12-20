"use client";

import { useState } from "react";
import { Dumbbell } from "lucide-react";
import { exerciseImageUrls } from "@/lib/exercise-image";

export function ExerciseThumbnail({ path, name, className = "size-16" }: { path?: string | null; name: string; className?: string }) {
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border bg-white ${className}`}>
    {path ? <ThumbnailImage key={path} path={path} name={name} /> : <Dumbbell className="size-5 text-[#256b45]" aria-label="Image unavailable" />}
  </span>;
}
function ThumbnailImage({ path, name }: { path: string; name: string }) {
  const urls = exerciseImageUrls(path, true);
  const [index, setIndex] = useState(0);
  if (index >= urls.length) return <Dumbbell className="size-5 text-[#256b45]" aria-label={`Image unavailable for ${name}`} />;
  // Local assets are pre-generated WebP thumbnails. Remote CDN assets remain immutable.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={urls[index]} alt={`${name} illustration`} width={96} height={96} loading="lazy" decoding="async" className="size-full object-contain p-1" onError={() => setIndex(value => value + 1)} />;
}
