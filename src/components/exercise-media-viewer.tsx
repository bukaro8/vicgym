"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ResponsiveEquipmentImage } from "./responsive-equipment-image";

const preferenceKey = "vicgym-auto-exercise-video";
const subscribePreference = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("vicgym-video-preference", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("vicgym-video-preference", callback); };
};
const preferenceSnapshot = () => { try { return window.localStorage.getItem(preferenceKey) === "true"; } catch { return false; } };

export function ExerciseMediaViewer({ image, videoPath, active = true, preferenceControl = true }: {
  image: { storagePath: string; altText: string; provider?: string } | null;
  videoPath?: string | null;
  active?: boolean;
  preferenceControl?: boolean;
}) {
  const auto = useSyncExternalStore(subscribePreference, preferenceSnapshot, () => false);
  const container = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [choice, setChoice] = useState<"image" | "video" | null>(null);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [online, setOnline] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!videoPath) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReduced(media.matches);
    const updateNetwork = () => setOnline(navigator.onLine);
    const updatePage = () => { setPageVisible(!document.hidden); if (document.hidden) video.current?.pause(); };
    updateMotion(); updateNetwork(); updatePage();
    media.addEventListener("change", updateMotion);
    window.addEventListener("online", updateNetwork); window.addEventListener("offline", updateNetwork);
    document.addEventListener("visibilitychange", updatePage);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.1 });
    if (container.current) observer.observe(container.current);
    return () => {
      observer.disconnect(); media.removeEventListener("change", updateMotion);
      window.removeEventListener("online", updateNetwork); window.removeEventListener("offline", updateNetwork);
      document.removeEventListener("visibilitychange", updatePage);
    };
  }, [videoPath]);
  const selected = choice ?? (auto && !reduced ? "video" : "image");
  const playing = selected === "video" && Boolean(videoPath) && active && visible && pageVisible && online && !failed;
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (playing && !reduced && !document.hidden) void element.play().catch(() => { /* Native controls remain available when autoplay is blocked. */ });
    else element.pause();
    return () => element.pause();
  }, [playing, reduced]);

  return <div ref={container}>
    {videoPath && <div className="flex min-h-11 items-center gap-2 border-b p-2">
      <button type="button" aria-pressed={!playing && selected !== "video"} onClick={() => setChoice("image")} className="min-h-11 rounded-xl border px-4 text-sm">Image</button>
      <button type="button" aria-pressed={selected === "video"} disabled={!online} onClick={() => { setFailed(false); setChoice("video"); }} className="min-h-11 rounded-xl border px-4 text-sm disabled:opacity-50">Video</button>
    </div>}
    {playing ? <video ref={video} src={videoPath!} poster={image?.storagePath} preload="none" muted loop playsInline controls autoPlay={!reduced}
      onError={() => setFailed(true)} className="aspect-[4/3] max-h-[34rem] w-full bg-black object-contain" aria-label="Exercise movement demonstration" /> :
      <ResponsiveEquipmentImage image={image} sizes="(max-width: 1024px) 100vw, 960px" className="max-h-[34rem] object-contain" />}
    {failed && <p role="status" className="p-2 text-sm">Video unavailable. Showing the illustration.</p>}
    {videoPath && preferenceControl && <label className="flex min-h-11 items-center gap-2 px-3 text-sm">
      <input type="checkbox" checked={auto} onChange={(event) => {
        try { window.localStorage.setItem(preferenceKey, String(event.target.checked)); } catch { /* Session UI remains usable if storage is unavailable. */ }
        window.dispatchEvent(new Event("vicgym-video-preference"));
      }} />Automatically play exercise videos on this device
    </label>}
  </div>;
}
