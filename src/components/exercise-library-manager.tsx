"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { uploadCloudinary, type UploadProgress } from "@/lib/cloudinary-upload";
import type { LibraryInput, MediaChoice } from "@/lib/library-input";
import { getExercisePrimaryMedia, getExerciseVideoMedia, hasExerciseIllustration, type ExerciseDisplayMedia } from "@/lib/exercise-media";
import { ExerciseMediaViewer } from "./exercise-media-viewer";

export type LibraryExercise = {
  id: string; slug: string; name: string; active: boolean; currentRevisionId: string | null;
  instructions: string | null; techniqueGuidance: string | null; techniqueUrl: string | null;
  measurementType?: "REPETITIONS" | "DURATION"; defaultDurationSeconds?: number | null;
  defaultTargetReps: number; defaultRestSeconds: number; repMode: LibraryInput["repMode"];
  loadTrackingType: LibraryInput["loadTrackingType"]; loadEntryMode: LibraryInput["loadEntryMode"]; loadMultiplier: string | number;
  muscles: Array<{ muscleId: string; role: string; muscle: { name: string; groupName: string | null } }>;
  requiredEquipment: Array<{ equipmentId: string }>;
  media: ExerciseDisplayMedia[];
  equipment: { type: string; media: ExerciseDisplayMedia[] } | null;
};
type Muscle = { id: string; name: string; groupName: string | null };
type Equipment = { id: string; name: string; available: boolean };
type Uploaded = { id: string; storagePath: string; byteSize: number; durationSeconds?: number | null };
const control = "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const button = "min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50";

function initialInput(primary: string): LibraryInput {
  return { baseRevisionId: null, slug: "", name: "", active: true, instructions: "", techniqueGuidance: "",
    measurementType: "REPETITIONS", defaultDurationSeconds: null, defaultTargetReps: 12, defaultRestSeconds: 90, primaryMuscleId: primary, secondaryMuscleIds: [],
    equipmentIds: [], repMode: "TOTAL", loadTrackingType: "KILOGRAM", loadEntryMode: "TOTAL_LOAD",
    loadMultiplier: 1, techniqueUrl: "", image: { action: "keep" }, video: { action: "keep" } };
}

export function ExerciseLibraryManager({ exercises, muscles, equipment }: {
  exercises: LibraryExercise[]; muscles: Muscle[]; equipment: Equipment[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [status, setStatus] = useState("all");
  const [missing, setMissing] = useState("");
  const [draft, setDraft] = useState<LibraryInput | null>(null);
  const [source, setSource] = useState<LibraryExercise | null>(null);
  const [imageUpload, setImageUpload] = useState<Uploaded | null>(null);
  const [videoUpload, setVideoUpload] = useState<Uploaded | null>(null);
  const [preview, setPreview] = useState<LibraryInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uploadAbort = useRef<AbortController | null>(null);
  const [retryFile, setRetryFile] = useState<{ file: File; kind: "IMAGE" | "VIDEO" } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  useEffect(() => () => uploadAbort.current?.abort(), []);
  const [notice, setNotice] = useState("");

  function edit(exercise?: LibraryExercise, duplicate = false, active?: boolean) {
    setError(""); setNotice(""); setPreview(null); setImageUpload(null); setVideoUpload(null);
    setSource(exercise ?? null); setRetryFile(null);
    setDraft(exercise ? {
      ...initialInput(muscles[0]?.id ?? ""),
      exerciseId: duplicate ? undefined : exercise.id, duplicateFromId: duplicate ? exercise.id : undefined,
      baseRevisionId: duplicate ? null : exercise.currentRevisionId, slug: duplicate ? `${exercise.slug}-copy` : exercise.slug,
      name: duplicate ? `${exercise.name} (copy)` : exercise.name, active: active ?? (duplicate ? true : exercise.active),
      instructions: exercise.instructions ?? "", techniqueGuidance: exercise.techniqueGuidance ?? "",
      techniqueUrl: exercise.techniqueUrl ?? "", defaultTargetReps: exercise.defaultTargetReps,
      measurementType: exercise.measurementType ?? "REPETITIONS", defaultDurationSeconds: exercise.defaultDurationSeconds ?? null, defaultRestSeconds: exercise.defaultRestSeconds, repMode: exercise.repMode,
      loadTrackingType: exercise.loadTrackingType, loadEntryMode: exercise.loadEntryMode, loadMultiplier: Number(exercise.loadMultiplier),
      primaryMuscleId: exercise.muscles.find((item) => item.role === "PRIMARY")?.muscleId ?? muscles[0]?.id ?? "",
      secondaryMuscleIds: exercise.muscles.filter((item) => item.role === "SECONDARY").map((item) => item.muscleId),
      equipmentIds: exercise.requiredEquipment.map((item) => item.equipmentId),
    } : initialInput(muscles[0]?.id ?? ""));
  }
  function update<K extends keyof LibraryInput>(key: K, value: LibraryInput[K]) {
    setDraft((current) => {
      if (!current) return null;
      const next = { ...current, [key]: value };
      if (key === "primaryMuscleId") next.secondaryMuscleIds = current.secondaryMuscleIds.filter((id) => id !== value);
      return next;
    });
    setPreview(null);
  }
  async function send(action: "preview" | "publish") {
    if (!draft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, input: action === "publish" ? preview : draft }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (action === "preview") setPreview(result.input);
      else { setDraft(null); setPreview(null); setNotice("Exercise revision published."); router.refresh(); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Request failed"); }
    finally { setBusy(false); }
  }
  async function upload(file: File | undefined, kind: "IMAGE" | "VIDEO") {
    if (!file || !draft) return;
    const controller = new AbortController();
    uploadAbort.current = controller;
    setRetryFile({ file, kind });
    setBusy(true); setError(""); setPreview(null);
    try {
      const result = await uploadCloudinary(file, kind, controller.signal, setUploadProgress);
      if (kind === "IMAGE") setImageUpload(result); else setVideoUpload(result);
      update(kind === "IMAGE" ? "image" : "video", { action: "replace", assetId: result.id, alt: draft.name || "Exercise demonstration" });
      setRetryFile(null);
    } catch (cause) {
      setError(cause instanceof DOMException && cause.name === "AbortError" ? "Upload cancelled. Existing media is unchanged." : cause instanceof Error ? cause.message : "Upload failed");
    } finally { setBusy(false); setUploadProgress(null); uploadAbort.current = null; }
  }

  async function setEquipmentAvailable(item: Equipment) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/library/equipment", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, available: !item.available }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Equipment update failed");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Equipment update failed"); }
    finally { setBusy(false); }
  }

  const filtered = exercises.filter((exercise) => {
    const image = hasExerciseIllustration(exercise), video = getExerciseVideoMedia(exercise);
    return (!query || `${exercise.name} ${exercise.slug}`.toLowerCase().includes(query.toLowerCase())) &&
      (!group || exercise.muscles.some((item) => item.muscle.groupName === group || item.muscleId === group)) &&
      (!equipmentId || exercise.requiredEquipment.some((item) => item.equipmentId === equipmentId)) &&
      (status === "all" || exercise.active === (status === "active")) &&
      (missing !== "image" || !image) && (missing !== "video" || !video);
  });
  const image = draft?.image.action === "remove" ? null : imageUpload && draft?.image.action === "replace" ?
    { storagePath: imageUpload.storagePath, altText: draft.image.alt, provider: "vicgym-upload" } : source ? getExercisePrimaryMedia(source) : null;
  const videoPath = draft?.video.action === "remove" ? null : videoUpload && draft?.video.action === "replace" ?
    videoUpload.storagePath : source ? getExerciseVideoMedia(source)?.storagePath : null;

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">Exercise library</h1><button className={button} disabled={busy} onClick={() => edit()}>Create exercise</button></div>
    <details className="mt-4 rounded-xl border p-3"><summary className="cursor-pointer font-semibold">Equipment availability</summary><p className="mt-2 text-sm text-muted-foreground">Enable equipment only after confirming it is available. Every required item must be available for coaching selection.</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{equipment.map((item) => <label key={item.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={item.available} disabled={busy} onChange={() => void setEquipmentAvailable(item)}/>{item.name}</label>)}</div></details>
    {error && !draft && <p role="alert" className="mt-3 text-destructive">{error}</p>}
    {notice && <p role="status" className="mt-3 text-primary">{notice}</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <input aria-label="Search exercises" className={control} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or slug" />
      <select aria-label="Filter by muscle" className={control} value={group} onChange={(event) => setGroup(event.target.value)}><option value="">All muscles</option>
        {[...new Set(muscles.map((item) => item.groupName).filter(Boolean))].map((name) => <option key={name!} value={name!}>{name}</option>)}
        {muscles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <select aria-label="Filter by equipment" className={control} value={equipmentId} onChange={(event) => setEquipmentId(event.target.value)}><option value="">All equipment</option>{equipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <select aria-label="Filter by status" className={control} value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="archived">Archived</option></select>
      <select aria-label="Filter missing media" className={control} value={missing} onChange={(event) => setMissing(event.target.value)}><option value="">All media</option><option value="image">Missing illustration</option><option value="video">Missing video</option></select>
    </div>
    <p className="mt-3 text-sm text-muted-foreground">{filtered.length} exercises</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {filtered.map((exercise) => <article key={exercise.id} className="rounded-2xl border bg-card p-4">
        <div className="flex justify-between gap-3"><h2 className="font-semibold">{exercise.name}</h2><span className="text-sm">{exercise.active ? "Active" : "Archived"}</span></div>
        <p className="mt-2 text-sm text-muted-foreground">{hasExerciseIllustration(exercise) ? "Illustration available" : "Illustration missing"} · {getExerciseVideoMedia(exercise) ? "Video available" : "Video missing"}</p>
        <div className="mt-3 flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => edit(exercise)}>Edit</button><button className={button} disabled={busy} onClick={() => edit(exercise, true)}>Duplicate</button><button className={button} disabled={busy} onClick={() => edit(exercise, false, !exercise.active)}>{exercise.active ? "Archive" : "Reactivate"}</button></div>
      </article>)}
    </div>
    {draft && <EditorDialog busy={busy} onClose={() => setDraft(null)}>
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between gap-4"><h2 className="text-2xl font-semibold">{draft.exerciseId ? "Edit exercise" : "Create exercise"}</h2><button className={button} disabled={busy} onClick={() => setDraft(null)}>Close draft</button></div>
        <p className="mt-2 text-sm text-muted-foreground">Changes become available after preview and publication.</p>
        <form className="mt-5 space-y-5" onSubmit={(event) => { event.preventDefault(); void send("preview"); }}>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm">Name<input className={control} required value={draft.name} onChange={(event) => update("name", event.target.value)}/></label>
            <label className="text-sm">Slug<input className={control} required disabled={Boolean(draft.exerciseId)} value={draft.slug} onChange={(event) => update("slug", event.target.value)}/></label>
            <label className="text-sm">Status<select className={control} value={String(draft.active)} onChange={(event) => update("active", event.target.value === "true")}><option value="true">Active</option><option value="false">Archived</option></select></label>
            <label className="text-sm">Primary muscle<select className={control} value={draft.primaryMuscleId} onChange={(event) => update("primaryMuscleId", event.target.value)}>{muscles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm sm:col-span-2">Instructions<textarea className={control} rows={4} value={draft.instructions} onChange={(event) => update("instructions", event.target.value)}/></label>
            <label className="text-sm sm:col-span-2">Technique guidance<textarea className={control} rows={3} value={draft.techniqueGuidance} onChange={(event) => update("techniqueGuidance", event.target.value)}/></label>
            {draft.measurementType !== "DURATION" && <label className="text-sm">Default repetitions<input type="number" min={1} max={1000} className={control} value={draft.defaultTargetReps} onChange={(event) => update("defaultTargetReps", Number(event.target.value))}/></label>}
            <label className="text-sm">Default rest (seconds)<input type="number" min={0} max={3600} className={control} value={draft.defaultRestSeconds} onChange={(event) => update("defaultRestSeconds", Number(event.target.value))}/></label>
            <label className="text-sm">Tracking<select className={control} value={draft.loadTrackingType} onChange={(event) => update("loadTrackingType", event.target.value as LibraryInput["loadTrackingType"])}>{["KILOGRAM", "MACHINE_LEVEL", "BODYWEIGHT", "REPS_ONLY"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <label className="text-sm">Load entry<select className={control} value={draft.loadEntryMode} onChange={(event) => update("loadEntryMode", event.target.value as LibraryInput["loadEntryMode"])}>{["TOTAL_LOAD", "PER_DUMBBELL", "STACK_TOTAL", "BODYWEIGHT", "NONE"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <label className="text-sm">Measurement<select className={control} value={draft.measurementType} onChange={(event) => { update("measurementType", event.target.value as LibraryInput["measurementType"]); update("defaultDurationSeconds", event.target.value === "DURATION" ? 30 : null); }}><option value="REPETITIONS">Repetitions</option><option value="DURATION">Duration (seconds)</option></select></label>
            {draft.measurementType === "DURATION" && <label className="text-sm">Default duration (seconds)<input type="number" min={1} max={86400} className={control} value={draft.defaultDurationSeconds ?? 30} onChange={(event) => update("defaultDurationSeconds", Number(event.target.value))}/></label>}
            <label className="text-sm">Repetitions<select className={control} value={draft.repMode} onChange={(event) => update("repMode", event.target.value as LibraryInput["repMode"])}><option value="TOTAL">Total</option><option value="PER_SIDE">Per side</option></select></label>
            <label className="text-sm">Volume multiplier<input type="number" step="0.001" min={0.001} max={10} className={control} value={draft.loadMultiplier} onChange={(event) => update("loadMultiplier", Number(event.target.value))}/></label>
            <p className="text-xs text-muted-foreground sm:col-span-2">Use 2 to count both dumbbells for per-dumbbell volume, or 1 for total-load volume. Published exercises must be duplicated to change load or rep conventions.</p>
            <label className="text-sm sm:col-span-2">YouTube tutorial (optional)<input type="url" className={control} value={draft.techniqueUrl} onChange={(event) => update("techniqueUrl", event.target.value)} placeholder="https://www.youtube.com/watch?v=…"/></label>
          </fieldset>
          <Selection title="Secondary muscles" items={muscles.filter((item) => item.id !== draft.primaryMuscleId)} value={draft.secondaryMuscleIds} disabled={busy} onChange={(value) => update("secondaryMuscleIds", value)}/>
          <Selection title="Required equipment" items={equipment.map((item) => ({ ...item, name: item.name + (item.available ? "" : " (unavailable)") }))} value={draft.equipmentIds} disabled={busy} onChange={(value) => update("equipmentIds", value)}/>
          <div className="grid gap-4 sm:grid-cols-2">
            <MediaUpload title="Illustration" kind="IMAGE" busy={busy} choice={draft.image} upload={imageUpload} onFile={(file) => void upload(file, "IMAGE")} onChange={(choice) => update("image", choice)}/>
            <MediaUpload title="MP4 demonstration" kind="VIDEO" busy={busy} choice={draft.video} upload={videoUpload} onFile={(file) => void upload(file, "VIDEO")} onChange={(choice) => update("video", choice)}/>
          </div>
          <ExerciseMediaViewer image={image} videoPath={videoPath} preferenceControl={false}/>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {uploadProgress && <div role="status" className="space-y-2 text-sm">
            <p>{uploadProgress.stage === "preparing" ? "Resizing and compressing…" : uploadProgress.stage === "uploading" ? `Uploading ${uploadProgress.percent ?? 0}%` : "Cloudinary is processing and verifying…"}</p>
            {uploadProgress.stage === "uploading" && <progress max={100} value={uploadProgress.percent} className="w-full"/>}
            <button type="button" className={button} onClick={() => uploadAbort.current?.abort()}>Cancel upload</button>
          </div>}
          {!busy && retryFile && <button type="button" className={button} onClick={() => { const pending = retryFile; if (pending) void upload(pending.file, pending.kind); }}>Retry upload</button>}
          {busy && !uploadProgress && <p role="status">Processing…</p>}
          <button className={button + " bg-primary text-primary-foreground"} disabled={busy} type="submit">Preview revision</button>
        </form>
        {preview && <section aria-label="Revision preview" className="mt-6 rounded-2xl border bg-card p-5">
          <h3 className="text-lg font-semibold">Publish {preview.name}?</h3>
          <dl className="mt-3 grid gap-2 text-sm">
            <div><dt className="font-semibold">Status</dt><dd>{source?.active === preview.active ? "" : "Change to "}{preview.active ? "Active" : "Archived"}</dd></div>
            <div><dt className="font-semibold">Primary muscle</dt><dd>{muscles.find((item) => item.id === preview.primaryMuscleId)?.name}</dd></div>
            <div><dt className="font-semibold">Secondary muscles</dt><dd>{muscles.filter((item) => preview.secondaryMuscleIds.includes(item.id)).map((item) => item.name).join(", ") || "None"}</dd></div>
            <div><dt className="font-semibold">Equipment</dt><dd>{equipment.filter((item) => preview.equipmentIds.includes(item.id)).map((item) => item.name).join(", ") || "None"}</dd></div>
            <div><dt className="font-semibold">Defaults</dt><dd>{preview.measurementType === "DURATION" ? `${preview.defaultDurationSeconds}s` : `${preview.defaultTargetReps} reps`} · {preview.defaultRestSeconds}s rest · {preview.repMode}</dd></div>
            <div><dt className="font-semibold">Measurement</dt><dd>{preview.measurementType === "DURATION" ? `${preview.defaultDurationSeconds}s · ` : ""}{preview.loadTrackingType} · {preview.loadEntryMode} · volume × {preview.loadMultiplier}</dd></div>
            <div><dt className="font-semibold">Instructions</dt><dd className="whitespace-pre-wrap">{preview.instructions || "None"}</dd></div>
            <div><dt className="font-semibold">Technique</dt><dd className="whitespace-pre-wrap">{preview.techniqueGuidance || "None"}</dd></div>
            <div><dt className="font-semibold">YouTube tutorial</dt><dd>{preview.techniqueUrl || "None"}</dd></div>
            <div><dt className="font-semibold">Media</dt><dd>Illustration {preview.image.action} · Video {preview.video.action}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">Publishes a new exercise version. Existing programmes and logged workouts keep their recorded exercise version.</p>
          <button className={button + " mt-4 bg-primary text-primary-foreground"} disabled={busy} onClick={() => void send("publish")}>Publish revision</button>
        </section>}
      </div>
    </EditorDialog>}
  </>;
}

function Selection({ title, items, value, onChange, disabled }: { title: string; items: { id: string; name: string }[]; value: string[]; onChange: (value: string[]) => void; disabled: boolean }) {
  return <fieldset disabled={disabled} className="rounded-2xl border p-4"><legend className="px-1 text-sm font-semibold">{title}</legend><div className="grid gap-1 sm:grid-cols-2">{items.map((item) => <label key={item.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.includes(item.id)} onChange={(event) => onChange(event.target.checked ? [...value, item.id] : value.filter((id) => id !== item.id))}/>{item.name}</label>)}</div></fieldset>;
}

function MediaUpload({ title, kind, busy, choice, upload, onFile, onChange }: { title: string; kind: "IMAGE" | "VIDEO"; busy: boolean; choice: MediaChoice; upload: Uploaded | null; onFile: (file?: File) => void; onChange: (choice: MediaChoice) => void }) {
  return <fieldset disabled={busy} className="rounded-2xl border p-4"><legend className="px-1 font-semibold">{title}</legend>
    <input type="file" aria-label={`Upload ${title}`} accept={kind === "IMAGE" ? "image/png,image/jpeg,image/webp" : "video/mp4"} onChange={(event) => onFile(event.target.files?.[0])} className="min-h-11 max-w-full text-sm"/>
    <p className="text-xs text-muted-foreground">{kind === "IMAGE" ? "PNG, JPEG or WebP originals up to 50 MB and 25 megapixels. Resized to 1280 pixels before upload." : "Gemini MP4 up to 100 MB. Cloudinary stores a silent 5–10 second H.264 clip, up to 720p."}</p>
    {upload && <p className="mt-2 text-sm">{(upload.byteSize / 1024 / 1024).toFixed(2)} MB{upload.durationSeconds ? ` · ${upload.durationSeconds.toFixed(1)}s` : ""}</p>}
    {choice.action === "replace" && <label className="mt-2 block text-sm">Description<input className={control} value={choice.alt} onChange={(event) => onChange({ ...choice, alt: event.target.value })}/></label>}
    <div className="mt-3 flex gap-2"><button type="button" className={button} onClick={() => onChange({ action: "remove" })}>Remove</button><button type="button" className={button} onClick={() => onChange({ action: "keep" })}>Keep existing</button></div>
    <p className="mt-2 text-sm">{choice.action === "remove" ? "Will remove on publication" : choice.action === "replace" ? "Will replace on publication" : "Keeping current media"}</p>
  </fieldset>;
}

function EditorDialog({ children, busy, onClose }: { children: ReactNode; busy: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-label="Exercise editor" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-background p-4 pb-12 text-foreground sm:p-8">{children}</dialog>;
}
