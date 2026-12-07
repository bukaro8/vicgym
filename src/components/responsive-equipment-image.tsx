"use client";

import { useState } from "react";
import { exerciseImageUrls } from "@/lib/exercise-image";
import { ImageIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type EquipmentImage = { storagePath: string; altText: string; provider?: string };

export function ResponsiveEquipmentImage({ image, className, sizes = "(max-width: 640px) 100vw, 50vw", priority = false, placeholderTitle = "Exercise image not yet available", placeholderDescription = "A movement-specific image has not been added yet." }: Readonly<{ image?: EquipmentImage | null; className?: string; sizes?: string; priority?: boolean; placeholderTitle?: string; placeholderDescription?: string }>) {
  const [failed, setFailed] = useState<{ path: string; stage: number } | null>(null);
  const stage = image && failed?.path === image.storagePath ? failed.stage : 0;
  if (!image || stage === 2) {
    return (
      <div className={cn("grid aspect-[4/3] place-items-center bg-accent p-5 text-center text-primary", className)}>
        <div>
          <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-primary/15 bg-card/75"><ImageIcon className="size-6" aria-hidden="true" /></span>
          <p className="mt-3 text-sm font-semibold">{placeholderTitle}</p>
          <p className="mx-auto mt-1 max-w-52 text-xs leading-5 text-accent-foreground/80">{placeholderDescription}</p>
        </div>
      </div>
    );
  }

  const candidates = exerciseImageUrls(image.storagePath);
  const original = candidates[candidates.length - 1];
  const responsive = candidates.length === 4 && stage === 0;
  const contain = ["vicgym-local", "vicgym-upload"].includes(image.provider ?? "") || image.storagePath.startsWith("https://res.cloudinary.com/");
  return <picture className={cn("block", contain && "bg-white p-3 sm:p-5")}>
    {responsive && <>
      <source type="image/avif" srcSet={`${candidates[0]} 640w, ${candidates[1]} 1280w`} sizes={sizes} />
      <source type="image/webp" srcSet={`${candidates[2]} 640w, ${candidates[3]} 1280w`} sizes={sizes} />
    </>}
    <img src={original} alt={image.altText} width={1280} height={960} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" onError={() => setFailed({ path: image.storagePath, stage: responsive ? 1 : 2 })} className={cn("aspect-[4/3] h-full w-full", contain ? "object-contain object-center" : "object-cover", className)} />
  </picture>;
}
