import { analyseProgramme, profileForSlot, type BuilderDocument, type BuilderProfile, type BuilderSlot } from "./programme-builder";
import { formatLoad } from "./load-tracking";

export type ReviewField = { label: string; value: string };
export type ReviewExercise = {
  exerciseId: string; revisionId: string | null; name: string; primaryMuscles: string[];
  imagePath: string | null; videoPath: string | null; position: number; fields: ReviewField[];
};
export type ReviewChange = {
  kind: "unchanged" | "added" | "removed" | "replaced" | "modified" | "reordered";
  before?: ReviewExercise; after?: ReviewExercise; changedFields: string[]; reordered: boolean; definitionChanged: boolean;
};
export type ReviewDay = {
  slug: string; name: string; previousName: string | null; kind: "added" | "removed" | "renamed" | "retained";
  reordered: boolean; minutes: number | null; exercises: number; sets: number; frequency: number; changes: ReviewChange[];
};
export type VisualProgrammeReview = {
  name: string; previousName: string | null; notes: string; previousNotes: string | null;
  schedule: Array<string | null> | null; previousSchedule: Array<string | null> | null; scheduleChanged: boolean;
  exerciseCount: number; workingSets: number; scheduledWorkingSets: number | null; trainingFrequency: number | null;
  sessionMinutes: { min: number; max: number } | null; analysis: ReturnType<typeof analyseProgramme>; days: ReviewDay[];
};

export function buildVisualProgrammeReview(previous: BuilderDocument | null, doc: BuilderDocument, catalogue: BuilderProfile[], profiles: Record<string, BuilderProfile>): VisualProgrammeReview {
  const analysis = analyseProgramme(doc, profiles, catalogue);
  const exercise = (slot: BuilderSlot, index: number): ReviewExercise => {
    const p = profileForSlot(slot, profiles, catalogue);
    return {
      exerciseId: slot.exerciseId, revisionId: slot.exerciseRevisionId, name: p?.name ?? "Exercise unavailable",
      primaryMuscles: p?.muscles.filter(m => m.role === "PRIMARY").map(m => m.name) ?? [],
      imagePath: p?.imagePath ?? null, videoPath: p?.videoPath ?? null, position: index + 1,
      fields: [
        { label: "Sets", value: String(slot.sets) },
        { label: "Target", value: slot.measurementType === "DURATION" ? `${slot.targetDurationSeconds} seconds${p?.repMode === "PER_SIDE" ? " per side" : ""}` : `${slot.targetReps} reps${p?.repMode === "PER_SIDE" ? " per side" : ""}` },
        { label: "Resistance", value: formatLoad(slot.loadTrackingType, slot.loadEntryMode, slot.loadValue, { legacyWeightKg: slot.legacyWeightKg, blank: "Not prescribed" }) },
        { label: "Rest", value: `${slot.restSeconds} seconds` },
        { label: "Automatic rest", value: slot.autoRest ? "On" : "Off" },
        { label: "Target effort", value: slot.targetRpe == null ? "Not prescribed" : `RPE ${slot.targetRpe}` },
        { label: "Progression", value: slot.progressionTarget || "None recorded" },
        { label: "Coaching notes", value: slot.coachingNotes || "None recorded" },
      ],
    };
  };
  const changesFor = (old: BuilderDocument["days"][number] | undefined, next: BuilderDocument["days"][number] | undefined): ReviewChange[] => {
    const before = old?.exercises.map(exercise) ?? [], after = next?.exercises.map(exercise) ?? [];
    const removed = before.filter(b => !after.some(a => a.exerciseId === b.exerciseId));
    const added = after.filter(a => !before.some(b => b.exerciseId === a.exerciseId));
    const paired = new Set<string>();
    const changes: ReviewChange[] = after.map(a => {
      let b = before.find(b => b.exerciseId === a.exerciseId);
      let replacement = false;
      // Full documents do not carry replacement intent. Pair only unambiguous
      // same-position swaps with a shared primary muscle; retain all other add/remove rows.
      if (!b && added.length === 1 && removed.length === 1 && a.position === removed[0].position && a.primaryMuscles.some(m => removed[0].primaryMuscles.includes(m))) {
        b = removed[0]; replacement = true; paired.add(b.exerciseId);
      }
      const changedFields = b ? a.fields.filter(f => b!.fields.find(old => old.label === f.label)?.value !== f.value).map(f => f.label) : [];
      const reordered = !!b && b.position !== a.position;
      const definitionChanged = !!b && !replacement && b.revisionId !== a.revisionId;
      return { kind: replacement ? "replaced" : !b ? "added" : changedFields.length || definitionChanged ? "modified" : reordered ? "reordered" : "unchanged", before: b, after: a, changedFields, reordered, definitionChanged };
    });
    for (const b of removed) if (!paired.has(b.exerciseId)) changes.push({ kind: "removed", before: b, changedFields: [], reordered: false, definitionChanged: false });
    return changes;
  };
  const days: ReviewDay[] = doc.days.map((day, i) => {
    const old = previous?.days.find(d => d.slug === day.slug), estimate = analysis.days.find(d => d.key === day.key);
    return { slug: day.slug, name: day.name, previousName: old?.name ?? null, kind: !old ? "added" : old.name !== day.name ? "renamed" : "retained", reordered: !!old && previous!.days.indexOf(old) !== i,
      minutes: estimate?.minutes ?? null, exercises: day.exercises.length, sets: day.exercises.reduce((n, s) => n + s.sets, 0), frequency: estimate?.frequency ?? 0, changes: changesFor(old, day) };
  });
  for (const day of previous?.days ?? []) if (!doc.days.some(d => d.slug === day.slug)) days.push({ slug: day.slug, name: day.name, previousName: day.name, kind: "removed", reordered: false, minutes: null, exercises: 0, sets: 0, frequency: 0, changes: changesFor(day, undefined) });
  const schedule = (d: BuilderDocument) => d.weeklySchedule?.map(k => d.days.find(day => day.key === k)?.name ?? null) ?? null;
  const scheduleIdentity = (d: BuilderDocument) => d.weeklySchedule?.map(k => d.days.find(day => day.key === k)?.slug ?? null) ?? null;
  const minutes = analysis.days.map(d => d.minutes);
  return {
    name: doc.name, previousName: previous?.name ?? null, notes: doc.notes, previousNotes: previous?.notes ?? null,
    schedule: schedule(doc), previousSchedule: previous ? schedule(previous) : null,
    scheduleChanged: !!previous && JSON.stringify(scheduleIdentity(previous)) !== JSON.stringify(scheduleIdentity(doc)),
    exerciseCount: doc.days.reduce((n, d) => n + d.exercises.length, 0), workingSets: doc.days.reduce((n, d) => n + d.exercises.reduce((s, e) => s + e.sets, 0), 0),
    scheduledWorkingSets: doc.weeklySchedule ? days.filter(d => d.kind !== "removed").reduce((n, d) => n + d.sets * d.frequency, 0) : null,
    trainingFrequency: doc.weeklySchedule ? doc.weeklySchedule.filter(Boolean).length : null,
    sessionMinutes: minutes.length ? { min: Math.min(...minutes), max: Math.max(...minutes) } : null,
    analysis, days,
  };
}
