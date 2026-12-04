"use client";

import { useEffect, useState } from "react";

/** Exercise work timer: independent of rest periods and resilient to background throttling. */
export function ExerciseCountdown({ setId, seconds, onRecorded }: { setId: string; seconds: number; onRecorded: (seconds: number) => void }) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(seconds);
  const key = `vicgym:work-timer:${setId}`;
  useEffect(() => {
    const restore = setTimeout(() => { try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { endsAt: number | null; remaining: number } | null;
      if (saved && Number.isFinite(saved.remaining)) { setEndsAt(saved.endsAt); setRemaining(saved.remaining); }
    } catch { /* A timer can still run without browser storage. */ } }, 0);
    return () => clearTimeout(restore);
  }, [key]);
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [endsAt]);
  function persist(end: number | null, left: number) {
    setEndsAt(end); setRemaining(left);
    try { localStorage.setItem(key, JSON.stringify({ endsAt: end, remaining: left })); } catch { /* Storage is optional. */ }
  }
  return <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-accent p-2 text-sm" aria-label="Exercise duration timer">
    <span role="timer" className="min-w-12 font-semibold tabular-nums">{remaining}s</span>
    {endsAt && remaining > 0 ? <button type="button" className="min-h-10 rounded-lg border px-3" onClick={() => persist(null, Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))}>Pause exercise timer</button> : <button type="button" className="min-h-10 rounded-lg border px-3" disabled={!remaining} onClick={() => persist(Date.now() + remaining * 1000, remaining)}>Start exercise timer</button>}
    <button type="button" className="min-h-10 rounded-lg border px-3" onClick={() => persist(null, seconds)}>Reset</button>
    <button type="button" className="min-h-10 rounded-lg border px-3" onClick={() => { const left = endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : remaining; persist(null, left); onRecorded(Math.max(0, seconds - left)); }}>Use elapsed seconds</button>
    <span className="text-xs text-muted-foreground">{remaining === 0 ? "Time reached. Record seconds and complete the set." : "Work timer · rest starts after saving the set"}</span>
  </div>;
}
