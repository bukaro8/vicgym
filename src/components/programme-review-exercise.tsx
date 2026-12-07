"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import { Dumbbell, Play } from "lucide-react";
import type { ReviewChange, ReviewExercise } from "@/lib/programme-review";
import { ExerciseMediaViewer } from "./exercise-media-viewer";

export const reviewChangeLabels = { unchanged: "Unchanged", added: "Added", removed: "Removed", replaced: "Replacement", modified: "Modified", reordered: "Reordered" };
const tones = {
  unchanged: "border-border bg-card", added: "border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20",
  removed: "border-rose-300 bg-rose-50/40 dark:bg-rose-950/20", replaced: "border-sky-300 bg-sky-50/40 dark:bg-sky-950/20",
  modified: "border-amber-300 bg-amber-50/40 dark:bg-amber-950/20", reordered: "border-primary/30 bg-primary/5",
};
function ExerciseCard({ exercise, caption, changedFields, previous, controls }: { exercise: ReviewExercise; caption?: string; changedFields: string[]; previous?: boolean; controls?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const core = ["Sets", "Target", "Resistance", "Rest"];
  return <div className="min-w-0 rounded-xl border bg-background/90 p-3 sm:p-4">
    {caption && <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">{caption} · exercise {exercise.position}</p>}
    <div className="flex items-start gap-3">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border bg-white sm:size-24">
        {exercise.imagePath ? (
          // Same thumbnail delivery as the programme catalogue picker; no video fetch on card load.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={exercise.imagePath} alt={`${exercise.name} illustration`} width={96} height={96} loading="lazy" decoding="async" className="size-full object-contain" />
        ) : <Dumbbell className="size-6 text-primary" aria-label="Illustration unavailable" />}
      </div>
      <div className="min-w-0 flex-1"><h4 className="break-words font-semibold">{exercise.name}</h4><p className="mt-1 text-xs text-muted-foreground">{exercise.primaryMuscles.join(" · ") || "Primary muscle not recorded"}</p>
        {exercise.videoPath && <button type="button" aria-expanded={open} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary" onClick={() => setOpen(!open)}><Play className="size-3.5" aria-hidden="true" />{open ? "Close preview" : "Preview movement"}</button>}
      </div>
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
      {exercise.fields.filter(f => core.includes(f.label)).map(f => <div key={f.label} className={`rounded-lg px-2 py-1.5 ${changedFields.includes(f.label) ? previous ? "bg-rose-100 text-rose-950 dark:bg-rose-950 dark:text-rose-100" : "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100" : "bg-muted/50"}`}><dt className="text-xs opacity-75">{f.label}</dt><dd className="mt-0.5 break-words font-semibold">{f.value}</dd></div>)}
    </dl>
    {exercise.fields.filter(f => !core.includes(f.label) && (changedFields.includes(f.label) || !["None recorded", "Not prescribed"].includes(f.value))).map(f => <p className={`mt-2 whitespace-pre-wrap break-words text-xs ${changedFields.includes(f.label) ? previous ? "font-medium text-rose-800 dark:text-rose-200" : "font-medium text-emerald-800 dark:text-emerald-200" : "text-muted-foreground"}`} key={f.label}><span className="font-semibold">{f.label}:</span> {f.value}</p>)}
    {controls}
    {open && <div className="mt-3 overflow-hidden rounded-xl border [&_img]:max-h-64 [&_video]:max-h-64"><ExerciseMediaViewer image={exercise.imagePath ? { storagePath: exercise.imagePath, altText: exercise.name } : null} videoPath={exercise.videoPath} active={open} preferenceControl={false} /></div>}
  </div>;
}
export function ProgrammeReviewExercise({ change, controls }: { change: ReviewChange; controls?: ReactNode }) {
  const compare = !!change.before && !!change.after && (change.kind !== "unchanged" || !!controls);
  return <article className={`rounded-2xl border p-3 sm:p-4 ${tones[change.kind]}`} aria-label={`${reviewChangeLabels[change.kind]} exercise: ${change.after?.name ?? change.before?.name}`}>
    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full border bg-background px-2.5 py-1 font-bold">{reviewChangeLabels[change.kind]}</span>{change.reordered && <span>Position {change.before?.position} → {change.after?.position}</span>}{change.definitionChanged && <span>Exercise definition updated</span>}</div>
    {change.kind === "replaced" && <p className="mb-3 text-xs text-muted-foreground">Likely replacement: same position and primary muscle. Confirm the coach’s intent.</p>}
    <div className={compare ? "grid min-w-0 gap-3 md:grid-cols-2" : "min-w-0"}>
      {compare ? <><ExerciseCard exercise={change.before!} caption="Previous" changedFields={change.changedFields} previous /><ExerciseCard exercise={change.after!} caption="Proposed" changedFields={change.changedFields} controls={controls} /></> : <ExerciseCard exercise={(change.after ?? change.before)!} caption={change.kind === "removed" ? "Previous · removed from the new version" : undefined} changedFields={[]} previous={change.kind === "removed"} controls={change.after ? controls : undefined} />}
    </div>
  </article>;
}
