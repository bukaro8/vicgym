"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { openBulkPackage, type OpenBulkPackage } from "@/lib/bulk-exercise-zip";
import type { BulkBatch, BulkItem } from "@/lib/bulk-exercise-package";
import { uploadCloudinary, type UploadProgress } from "@/lib/cloudinary-upload";
const button = "min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50";
async function command(body: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/admin/library/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Import request failed");
  return result;
}
export function BulkExerciseImporter() {
  const [history, setHistory] = useState<BulkBatch[]>([]), [batch, setBatch] = useState<BulkBatch | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set()), [replace, setReplace] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [archiveHash, setArchiveHash] = useState<string | null>(null);
  const [canPause, setCanPause] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [validation, setValidation] = useState({ completed: 0, total: 0 });
  const [mediaPreview, setMediaPreview] = useState<{ id: string; image?: string; video?: string } | null>(null);
  const archive = useRef<OpenBulkPackage | null>(null), controller = useRef<AbortController | null>(null);
  const previewUrls = useRef<string[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/admin/library/imports", { signal: abort.signal }).then(async (r) => {
      if (!r.ok) throw new Error("Cannot load import history");
      setHistory(await r.json());
    }).catch((e) => { if (!abort.signal.aborted) setError(e.message); });
    return () => { abort.abort(); controller.current?.abort(); void archive.current?.close(); previewUrls.current.forEach(URL.revokeObjectURL); };
  }, []);
  function updateItem(id: string, data: Partial<BulkItem>) {
    setBatch((current) => current ? { ...current, items: current.items.map((i) => i.id === id ? { ...i, ...data } : i) } : null);
  }
  async function refresh(id?: string) {
    const response = await fetch("/api/admin/library/imports", { cache: "no-store" });
    if (!response.ok) throw new Error("Cannot refresh import history");
    const list: BulkBatch[] = await response.json(); setHistory(list);
    if (id) setBatch((current) => list.find((b) => b.id === id) ?? current);
  }
  async function open(file?: File) {
    if (!file) return;
    setBusy(true); setError(""); setBatch(null); setSelected(new Set()); setReplace(new Set()); setMediaPreview(null); setArchiveHash(null);
    previewUrls.current.forEach(URL.revokeObjectURL); previewUrls.current = [];
    const abort = new AbortController(); controller.current = abort;
    setCanPause(true);
    try {
      await archive.current?.close(); archive.current = null;
      const opened = await openBulkPackage(file, (completed, total, name) => { setValidation({ completed, total }); setMessage(`Validating ${name}`); }, abort.signal);
      archive.current = opened;
      const result: BulkBatch = await command({ action: "preview", manifest: opened.manifest }, abort.signal);
      if (result.packageHash !== opened.hash) throw new Error("Package fingerprint mismatch");
      setArchiveHash(opened.hash);
      setBatch(result); setMessage("Package validation complete. Review each proposal before approving. No exercises have been imported.");
      await refresh(result.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Package validation failed"); }
    finally { setBusy(false); setCanPause(false); controller.current = null; }
  }
  async function approve(ids: string[], acknowledgeDuplicates = false) {
    if (!batch) return;
    setBusy(true); setError("");
    try { await command({ action: "approve", ids, acknowledgeDuplicates }); await refresh(batch.id); setSelected(new Set()); }
    catch (e) { setError(e instanceof Error ? e.message : "Approval failed"); }
    finally { setBusy(false); }
  }
  async function previewMedia(item: BulkItem) {
    const record = archive.current?.manifest.exercises.find((r) => r.sourceId === item.sourceId);
    if (!record || !archive.current) return;
    setBusy(true); setError("");
    try {
      previewUrls.current.forEach(URL.revokeObjectURL); previewUrls.current = [];
      const urls: { id: string; image?: string; video?: string } = { id: item.id };
      for (const kind of ["image", "video"] as const) if (record[kind]) {
        urls[kind] = URL.createObjectURL(await archive.current.read(record[kind].path)); previewUrls.current.push(urls[kind]!);
      }
      setMediaPreview(urls);
    } catch (e) { setError(e instanceof Error ? e.message : "Media preview failed"); }
    finally { setBusy(false); }
  }
  async function run() {
    const opened = archive.current;
    if (!batch || !opened || opened.hash !== batch.packageHash) { setError("Reselect the same ZIP to validate and resume"); return; }
    const abort = new AbortController(); controller.current = abort;
    setCanPause(true);
    setBusy(true); setError(""); let consecutiveFailures = 0;
    try {
      for (const item of batch.items.filter((i) => i.approved && ["READY", "FAILED"].includes(i.status))) {
        if (abort.signal.aborted) break;
        const record = opened.manifest.exercises.find((r) => r.sourceId === item.sourceId)!;
        const assets: { imageAssetId?: string; videoAssetId?: string } = {};
        try {
          for (const [kind, field] of [["IMAGE", "imageAssetId"], ["VIDEO", "videoAssetId"]] as const) {
            const media = kind === "IMAGE" ? record.image : record.video;
            const present = kind === "IMAGE" ? item.preview.existingImage : item.preview.existingVideo;
            if (!media || item[field] || (present && !replace.has(item.id))) continue;
            setMessage(`${item.preview.input.name}: ${kind.toLowerCase()}`);
            const file = await opened.read(media.path, abort.signal);
            const asset = await uploadCloudinary(file, kind, abort.signal, setProgress);
            assets[field] = asset.id;
            await command({ action: "assets", itemId: item.id, assets: { [field]: asset.id } }, abort.signal);
            updateItem(item.id, { [field]: asset.id });
          }
          setProgress(null); setMessage(`Publishing ${item.preview.input.name}`);
          const result = await command({ action: "publish", itemId: item.id, replaceExistingMedia: replace.has(item.id) }, abort.signal);
          updateItem(item.id, { ...assets, status: "DONE", error: null, result }); consecutiveFailures = 0;
        } catch (e) {
          if (abort.signal.aborted) break;
          const detail = e instanceof Error ? e.message : "Import failed";
          updateItem(item.id, { ...assets, status: "FAILED", error: detail });
          await command({ action: "failure", itemId: item.id, error: detail.slice(0, 500) });
          if (++consecutiveFailures >= 5) { setError("Paused after five consecutive failures. Review errors and retry."); break; }
        }
      }
      setMessage(abort.signal.aborted ? "Paused. Reselect this package after reopening the page to resume." : "Processing finished. Successful exercises are checkpointed; failed exercises can be retried.");
      await refresh(batch.id);
    } catch (e) { setError(e instanceof Error ? e.message : "Import interrupted; reload history before retrying"); }
    finally { setBusy(false); setCanPause(false); controller.current = null; setProgress(null); }
  }
  const items = batch?.items ?? [], done = items.filter((i) => i.status === "DONE").length;
  const failed = items.filter((i) => i.status === "FAILED").length;
  const eligible = items.filter((i) => ["READY", "FAILED"].includes(i.status) && !i.preview.issues.length && i.preview.classification !== "Potential duplicate");
  const connected = !!archiveHash && archiveHash === batch?.packageHash;
  return <div className="space-y-5">
    <Link href="/admin/library" className="text-sm underline">Back to exercise library</Link>
    <h1 className="text-2xl font-semibold">Bulk exercise importer</h1>
    <p className="text-sm text-muted-foreground">Validate a ZIP locally, approve exercises, then publish immutable revisions. Media uploads directly to Cloudinary. Existing illustrations and videos are kept unless replacement is explicitly selected.</p>
    <label className="block rounded-2xl border p-4">Exercise ZIP package (up to 512 MiB)
      <input className="mt-3 block w-full text-sm" type="file" accept=".zip,application/zip" disabled={busy} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
    {message && <p role="status" className="text-sm">{message}</p>}
    {error && <p role="alert" className="rounded-xl border border-red-500 p-3 text-sm">{error}</p>}
    {busy && !batch && validation.total > 0 && <progress aria-label="Package validation" className="w-full accent-green-600" max={validation.total} value={validation.completed} />}
    {progress && <div className="space-y-2 text-sm">{progress.stage} {progress.percent === undefined ? "" : `${progress.percent}%`}<progress aria-label="Media upload" className="w-full accent-green-600" max={100} value={progress.percent} /></div>}
    {busy && canPause && <button className={button} onClick={() => controller.current?.abort()}>Pause processing</button>}
    {batch && <section className="space-y-4" aria-label="Package preview">
      <h2 className="text-lg font-semibold">{batch.name}</h2>
      <p className="text-sm">{done}/{items.length} imported · {items.length - done} remaining · {failed} failed · {items.filter((i) => i.imageAssetId).length + items.filter((i) => i.videoAssetId).length} media uploads verified</p>
      <progress aria-label="Import progress" className="w-full accent-green-600" max={items.length} value={done} />
      {!connected && <p className="text-sm">Reselect the original ZIP to validate local files and resume this import.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy || !connected || !eligible.length} onClick={() => setSelected(new Set(eligible.map((i) => i.id)))}>Select all validated</button>
        <button className={button} disabled={busy || !connected || !selected.size} onClick={() => void approve([...selected])}>Approve selected ({selected.size})</button>
        <button className={`${button} bg-primary text-primary-foreground`} disabled={busy || !connected || !items.some((i) => i.approved && ["READY", "FAILED"].includes(i.status))} onClick={() => void run()}>Import / retry approved exercises</button>
      </div>
      {items.map((item) => <article key={item.id} className="space-y-3 rounded-2xl border p-4">
        <div className="flex items-start gap-3">
          <input aria-label={`Select ${item.preview.input.name}`} type="checkbox" className="mt-1 size-5" disabled={busy || !connected || !eligible.some((i) => i.id === item.id)} checked={selected.has(item.id)} onChange={(e) => setSelected((s) => { const next = new Set(s); if (e.target.checked) next.add(item.id); else next.delete(item.id); return next; })} />
          <div><h3 className="font-semibold">{item.preview.input.name}</h3><p className="text-xs text-muted-foreground">{item.sourceId} · {item.preview.classification} · {item.status}{item.approved ? " · approved" : ""}</p></div>
        </div>
        {item.preview.labels && <p className="text-sm text-muted-foreground">Primary: {item.preview.labels.primaryMuscle} · Secondary: {item.preview.labels.secondaryMuscles.join(", ") || "None"} · Equipment: {item.preview.labels.equipment.join(", ") || "None"}</p>}
        <p className="text-sm">{item.preview.input.measurementType === "DURATION" ? `${item.preview.input.defaultDurationSeconds} seconds` : `${item.preview.input.defaultTargetReps} repetitions${item.preview.input.repMode === "PER_SIDE" ? " per side" : ""}`} · Rest: {item.preview.input.defaultRestSeconds}s · {item.preview.input.active ? "Active" : "Inactive"}</p>
        {[...item.preview.issues, ...item.preview.warnings, ...(item.error ? [item.error] : [])].map((issue, i) => <p key={i} className="text-sm">{issue}</p>)}
        {!!item.preview.candidates.length && <p className="text-sm">Possible matches: {item.preview.candidates.map((c) => `${c.name} (${c.slug})`).join(", ")}</p>}
        {item.preview.classification === "Potential duplicate" && !item.approved && item.status !== "DONE" && <button disabled={busy || !connected || !!item.preview.issues.length} className={button} onClick={() => void approve([item.id], true)}>I reviewed the duplicate candidates — approve this exercise</button>}
        {item.preview.classification === "Existing exercise" && item.status !== "DONE" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={replace.has(item.id)} onChange={(e) => setReplace((s) => { const n = new Set(s); if (e.target.checked) n.add(item.id); else n.delete(item.id); return n; })} />Replace existing media with package media</label>}
        <details><summary className="cursor-pointer text-sm underline">Review full definition and current values</summary><div className="grid gap-3 py-3 md:grid-cols-2"><pre className="overflow-auto whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-xs">Proposed: {JSON.stringify(item.preview.input, null, 2)}</pre>{item.preview.before && <pre className="overflow-auto whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-xs">Current: {JSON.stringify(item.preview.before, null, 2)}</pre>}</div></details>
        <button disabled={busy || !connected} className={button} onClick={() => void previewMedia(item)}>Preview package media</button>
        {mediaPreview?.id === item.id && <div className="flex flex-wrap gap-3">{mediaPreview.image && <Image unoptimized src={mediaPreview.image} width={176} height={126} alt={`${item.preview.input.name} thumbnail`} className="max-h-60 max-w-full rounded-xl object-contain" />}{mediaPreview.video && <video src={mediaPreview.video} controls muted loop playsInline preload="metadata" className="max-h-60 max-w-full rounded-xl" />}</div>}
      </article>)}
    </section>}
    <section className="space-y-2"><h2 className="text-lg font-semibold">Import history</h2>{!history.length && <p className="text-sm text-muted-foreground">No registered imports.</p>}{history.map((entry) => <button key={entry.id} disabled={busy} className={`${button} block w-full text-left`} onClick={() => { setBatch(entry); setSelected(new Set()); setReplace(new Set()); }}>{entry.name} · {entry.items.filter((i) => i.status === "DONE").length}/{entry.items.length} imported · {new Date(entry.createdAt).toLocaleDateString()}</button>)}</section>
  </div>;
}
