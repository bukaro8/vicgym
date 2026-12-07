"use client";
import type { ReactNode } from "react";
import type { ReviewChange } from "@/lib/programme-review";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Clock3, Dumbbell, Layers } from "lucide-react";
import type { ProgrammePublicationDetails as Details } from "@/lib/programme-changes";
import type { VisualProgrammeReview } from "@/lib/programme-review";
import { ProgrammeReviewExercise } from "./programme-review-exercise";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function Schedule({ values }: { values: Array<string | null> | null }) {
  return values ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">{values.map((name, i) => <div className={`min-w-0 rounded-xl border p-2.5 ${name ? "border-primary/20 bg-primary/5" : "bg-muted/40"}`} key={i}><p className="text-xs font-semibold text-muted-foreground">{weekdays[i]}</p><p className="mt-1 break-words text-sm font-medium">{name ?? "Recovery"}</p></div>)}</div> : <p className="rounded-xl border bg-muted/30 p-3 text-sm">Follow workout days in rotation. No fixed weekly frequency is prescribed.</p>;
}
export type ReviewControls = { exercise?: (day: string, change: ReviewChange) => ReactNode; day?: (slug: string) => ReactNode };
function VisualReview({ review, versionNumber, controls }: { review: VisualProgrammeReview; versionNumber?: number; controls?: ReviewControls }) {
  const [selected, setSelected] = useState(review.days[0]?.slug ?? ""), [modifiedOnly, setModifiedOnly] = useState(false);
  const id = useId(), day = review.days.find(d => d.slug === selected) ?? review.days[0];
  const groups = new Map<string, number>();
  for (const muscle of review.analysis.muscles) groups.set(muscle.group, (groups.get(muscle.group) ?? 0) + muscle.primarySets);
  const max = Math.max(1, ...groups.values());
  const changes = review.days.flatMap(d => d.changes).filter(c => c.kind !== "unchanged");
  const sessions = review.sessionMinutes ? review.sessionMinutes.min === review.sessionMinutes.max ? `≈ ${review.sessionMinutes.min} min` : `≈ ${review.sessionMinutes.min}–${review.sessionMinutes.max} min` : "Not estimated";
  const metrics = [
    { label: "Training frequency", value: review.trainingFrequency === null ? `${review.days.filter(d => d.kind !== "removed").length}-day rotation` : `${review.trainingFrequency} sessions / week`, icon: CalendarDays },
    { label: "Exercises in the plan", value: String(review.exerciseCount), icon: Dumbbell },
    { label: "Working sets in the plan", value: String(review.workingSets), icon: Layers },
    { label: "Estimated session", value: sessions, icon: Clock3 },
  ];
  const rows = day?.changes.filter(c => !modifiedOnly || c.kind !== "unchanged") ?? [];
  return <div className="space-y-5">
    <header><p className="text-xs font-bold uppercase tracking-wide text-primary">Proposed programme{versionNumber ? ` · Version ${versionNumber}` : ""}</p><h3 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{review.name}</h3>{review.previousName && review.previousName !== review.name && <p className="mt-2 text-sm text-muted-foreground">Renamed from <span className="line-through">{review.previousName}</span></p>}</header>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{metrics.map(({ label, value, icon: Icon }) => <div className="rounded-2xl border bg-background p-3 sm:p-4" key={label}><Icon className="mb-3 size-4 text-primary" aria-hidden="true" /><p className="text-lg font-semibold sm:text-xl">{value}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p></div>)}</div>
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
      <section className="min-w-0 rounded-2xl border bg-background p-4"><h4 className="font-semibold">Coaching summary</h4><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{review.notes || "No coaching rationale was supplied. Check the changes against the trainee’s goals and limitations."}</p><div className="mt-4 border-t pt-3 text-sm"><span className="font-semibold">{changes.length} exercise changes</span> · {review.days.filter(d => d.kind === "added").length} added days · {review.days.filter(d => d.kind === "removed").length} removed days · {review.days.filter(d => d.kind === "renamed").length} renamed days</div><p className="mt-3 text-xs text-muted-foreground">Session estimates use the builder’s work, between-set rest and transition assumptions. Warm-up and cardio are additional; these are planned estimates, not recorded training times.</p></section>
      <section className="min-w-0 rounded-2xl border bg-background p-4" aria-label="Muscle distribution"><h4 className="font-semibold">{review.trainingFrequency === null ? "Muscle distribution per rotation" : "Weekly muscle distribution"}</h4><p className="mt-1 text-xs text-muted-foreground">Primary working-set exposures; exercises with multiple primary muscles contribute to each group.</p><div className="mt-4 space-y-3">{[...groups].sort((a, b) => b[1] - a[1]).map(([name, sets]) => <div key={name}><div className="flex justify-between gap-2 text-xs"><span>{name}</span><span className="font-semibold">{sets} sets</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${sets / max * 100}%` }} /></div></div>)}</div>{review.scheduledWorkingSets !== null && <p className="mt-4 border-t pt-3 text-xs font-medium">{review.scheduledWorkingSets} scheduled working sets / week</p>}</section>
    </div>
    <section className="space-y-3" aria-label="Weekly schedule"><h4 className="font-semibold">Weekly schedule {review.scheduleChanged && <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-950">Changed</span>}</h4>{review.scheduleChanged ? <div className="space-y-3"><div><p className="mb-2 text-xs font-semibold text-muted-foreground">Previous</p><Schedule values={review.previousSchedule} /></div><div><p className="mb-2 text-xs font-semibold text-primary">Proposed</p><Schedule values={review.schedule} /></div></div> : <Schedule values={review.schedule} />}</section>
    <section className="min-w-0 space-y-4" aria-label="Visual workout preview">
      <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="text-lg font-semibold">Workout days</h4><label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={modifiedOnly} onChange={e => setModifiedOnly(e.target.checked)} />Show only modified exercises</label></div>
      <div role="tablist" aria-label="Workout days" className="flex max-w-full gap-2 overflow-x-auto pb-2">{review.days.map((d, index) => <button type="button" role="tab" key={d.slug} id={`${id}-tab-${index}`} aria-controls={`${id}-panel`} aria-selected={day?.slug === d.slug} tabIndex={day?.slug === d.slug ? 0 : -1} onClick={() => setSelected(d.slug)} onKeyDown={e => {
        const keys = ["ArrowLeft", "ArrowRight", "Home", "End"]; if (!keys.includes(e.key)) return; e.preventDefault();
        const next = e.key === "Home" ? 0 : e.key === "End" ? review.days.length - 1 : (index + (e.key === "ArrowRight" ? 1 : -1) + review.days.length) % review.days.length;
        setSelected(review.days[next].slug); (e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next])?.focus();
      }} className={`min-h-11 shrink-0 rounded-xl border px-4 py-2 text-sm font-semibold ${day?.slug === d.slug ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}><span className={d.kind === "removed" ? "line-through" : ""}>{d.name}</span>{d.kind !== "retained" && <span className="ml-2 text-xs font-normal">{d.kind === "removed" ? "Removed" : d.kind === "renamed" ? "Renamed" : "Added"}</span>}</button>)}</div>
      {day && <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${review.days.indexOf(day)}`} tabIndex={0} key={day.slug} className="min-w-0 space-y-3">
        <div className="rounded-xl border bg-muted/30 p-3"><h5 className="font-semibold">{day.name}</h5>{day.kind === "renamed" && <p className="mt-1 text-sm"><span className="text-muted-foreground line-through">{day.previousName}</span> → <span className="font-medium">{day.name}</span></p>}{day.kind === "removed" ? <p className="mt-1 text-sm text-rose-800 dark:text-rose-200">This day is removed from the proposed version. Historical workouts remain unchanged.</p> : <p className="mt-1 text-xs text-muted-foreground">{day.exercises} exercises · {day.sets} working sets · ≈ {day.minutes ?? "—"} min{review.trainingFrequency !== null ? ` · ${day.frequency}× / week` : ""}{day.reordered ? " · Day order changed" : ""}</p>}</div>
        {day.kind !== "removed" && controls?.day?.(day.slug)}
        <div className="grid min-w-0 gap-3 2xl:grid-cols-2">{rows.map((change, i) => <ProgrammeReviewExercise key={`${change.after?.exerciseId ?? change.before?.exerciseId}-${i}`} change={change} controls={controls?.exercise?.(day.slug, change)} />)}</div>{!rows.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No modified exercises in this day. Turn off the filter to see the full workout.</p>}
      </div>}
    </section>
    <details className="rounded-xl border p-3 text-sm"><summary className="cursor-pointer font-semibold">Detailed muscle coverage and equipment</summary><p className="mt-3 text-xs text-muted-foreground">Primary sets and secondary involvement are separate exposures, not additive totals.</p><ul className="mt-2 space-y-2">{review.analysis.muscles.map(m => <li className="flex flex-wrap justify-between gap-2" key={m.name}><span>{m.name}</span><span>{m.primarySets} primary · {m.secondarySets} secondary</span></li>)}</ul><p className="mt-3 text-sm">Equipment: {review.analysis.equipment.join(" · ") || "None required"}</p>{review.analysis.warnings.map(w => <p className="mt-2 text-sm text-amber-800 dark:text-amber-200" key={w}>{w}</p>)}</details>
  </div>;
}
export function ProgrammePublicationDetails({ details, versionNumber, controls }: { details?: Details; versionNumber?: number; controls?: ReviewControls }) {
  const target=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(details && !controls){target.current?.focus({preventScroll:true});target.current?.scrollIntoView?.({block:"start"});}},[details, controls]);
  if (!details) return null;
  return <div ref={target} tabIndex={-1} className="min-w-0 scroll-mt-64 space-y-4 outline-none lg:scroll-mt-40">{details.visual ? <VisualReview review={details.visual} versionNumber={versionNumber} controls={controls} /> : <div><h3 className="text-xl font-semibold">{details.programme.name}</h3><p className="mt-2 text-sm">Refresh the publication preview to load workout cards and comparisons.</p></div>}
    <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Advanced: identifiers and complete change record</summary><ul className="mt-3 space-y-2 break-words text-xs">{details.changes.map((change, i) => <li key={i}>{change}</li>)}</ul><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">{JSON.stringify(details, null, 2)}</pre></details>
  </div>;
}
