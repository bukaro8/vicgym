"use client";

import { useState } from "react";
import { builderDocumentSchema, defaultBuilderSlot, reorder, type BuilderDocument, type BuilderSlot } from "@/lib/programme-builder";
import { programmePublicationDetails } from "@/lib/programme-changes";
import { editReviewExercise, replaceReviewExercise, type ReviewEditorData } from "@/lib/programme-review-editor";
import { loadInputLabel } from "@/lib/load-tracking";
import { ProgrammePublicationDetails } from "./programme-publication-details";
import { ProgrammeExercisePicker } from "./programme-exercise-picker";

const button = "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
const input = "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
type Selection = { day: string; key: string; all: boolean };

export function InteractiveProgrammeReview({ data, versionNumber, busy, onDirty, onSave }: {
  data: ReviewEditorData; versionNumber: number; busy: boolean;
  onDirty: (dirty: boolean) => void; onSave: (document: BuilderDocument) => Promise<void>;
}) {
  const [original] = useState(data.document);
  const [doc, setDoc] = useState(data.document);
  const [saved, setSaved] = useState(JSON.stringify(data.document));
  const [history, setHistory] = useState<BuilderDocument[]>([]);
  const [editing, setEditing] = useState<Selection | null>(null);
  const [picker, setPicker] = useState<{ day: string; key?: string; all: boolean } | null>(null);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(doc) !== saved;
  function update(next: BuilderDocument) {
    onDirty(JSON.stringify(next) !== saved);
    setHistory(values => [...values.slice(-99), doc]);
    setDoc(next);
    setError("");
  }
  const details = programmePublicationDetails(data.previous, doc, Object.fromEntries(data.catalogue.map(e => [e.id, e.name])), data);
  function patch(selection: Selection, fields: Partial<BuilderSlot>) {
    update(editReviewExercise(doc, selection.day, selection.key, fields, selection.all));
  }
  async function save() {
    const validation = builderDocumentSchema.safeParse(doc);
    if (!validation.success) {
      setError(validation.error.issues.map(i => i.message).join(". "));
      return;
    }
    try { await onSave(validation.data); setSaved(JSON.stringify(doc)); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save changes"); }
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <button type="button" className={button} disabled={!history.length} onClick={() => {
        onDirty(JSON.stringify(history[history.length - 1]) !== saved); setDoc(history[history.length - 1]); setHistory(history.slice(0, -1)); setEditing(null);
      }}>Undo last change</button>
      <button type="button" className={button} onClick={() => { update(original); setEditing(null); }}>Restore original AI proposal</button>
      <button type="button" className={button + " border-primary text-primary"} disabled={!dirty} onClick={() => void save()}>Save changes and review</button>
      <p role="status" className="text-sm text-muted-foreground">{dirty ? "Draft adjustments awaiting validation and review" : "Draft saved · approval required to publish"}</p>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <ProgrammePublicationDetails details={details} versionNumber={versionNumber} controls={{
      day: slug => <button type="button" className={button} onClick={() => setPicker({ day: slug, all: false })}>Add exercise</button>,
      exercise: (slug, change) => {
        const day = doc.days.find(d => d.slug === slug);
        const slot = day?.exercises.find(s => s.exerciseId === change.after?.exerciseId);
        if (!slot || !day) return null;
        const index = day.exercises.indexOf(slot);
        const selection = { day: slug, key: slot.key, all: editing?.key === slot.key && editing.all };
        const baseline = original.days.find(d => d.slug === slug)?.exercises.find(s => s.key === slot.key);
        const adjusted = JSON.stringify(slot) !== JSON.stringify(baseline) || original.days.find(d => d.slug === slug)?.exercises.indexOf(baseline!) !== index;
        const multiple = doc.days.filter(d => d.exercises.some(s => s.exerciseId === slot.exerciseId)).length > 1;
        const isEditing = editing?.key === slot.key;
        const numeric = (label: string, field: "sets" | "targetReps" | "targetDurationSeconds" | "loadValue" | "restSeconds" | "targetRpe", min: number, max: number, step = 1) =>
          <label className="space-y-1 text-sm">{label}<input aria-label={label} className={input} type="number" min={min} max={max} step={step} value={slot[field] ?? ""} onChange={event => patch(selection, { [field]: event.target.value === "" ? (field === "targetRpe" || field === "loadValue" ? null : 0) : Number(event.target.value), ...(field === "loadValue" ? { legacyWeightKg: null } : {}) })} /></label>;
        return <div className="mt-3 space-y-3 border-t pt-3">
          {adjusted && <p className="text-xs font-semibold text-primary">Administrator adjusted</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} aria-expanded={isEditing} onClick={() => setEditing(isEditing ? null : { ...selection, all: false })}>{isEditing ? "Close edit" : "Edit"}</button>
            <button type="button" className={button} onClick={() => setPicker(selection)}>Replace</button>
            <button type="button" className={button} onClick={() => update({ ...doc, days: doc.days.map(d => ({ ...d, exercises: d.exercises.filter(s => !(selection.all ? s.exerciseId === slot.exerciseId : d.slug === slug && s.key === slot.key)) })) })}>Remove</button>
            <button type="button" className={button} disabled={index === 0} onClick={() => update({ ...doc, days: doc.days.map(d => d.slug === slug ? { ...d, exercises: reorder(d.exercises, index, index - 1) } : d) })}>Move up</button>
            <button type="button" className={button} disabled={index === day.exercises.length - 1} onClick={() => update({ ...doc, days: doc.days.map(d => d.slug === slug ? { ...d, exercises: reorder(d.exercises, index, index + 1) } : d) })}>Move down</button>
            <button type="button" className={button} disabled={!baseline || !adjusted} onClick={() => update({ ...doc, days: doc.days.map(d => d.slug === slug ? { ...d, exercises: reorder(d.exercises.map(s => s.key === slot.key ? baseline! : s), index, original.days.find(day => day.slug === slug)!.exercises.indexOf(baseline!)) } : d) })}>Undo changes</button>
          </div>
          {multiple && <label className="block text-sm">Apply changes to<select aria-label="Apply changes to" className={input} value={selection.all ? "all" : "day"} onChange={e => setEditing({ day: slug, key: slot.key, all: e.target.value === "all" })}><option value="day">This day only</option><option value="all">All occurrences of this exercise</option></select></label>}
          {isEditing && <div className="grid gap-3 sm:grid-cols-2">
            {numeric("Sets", "sets", 1, 20)}
            {slot.measurementType === "DURATION" ? numeric("Duration in seconds", "targetDurationSeconds", 1, 86400) : numeric("Repetitions", "targetReps", 1, 999)}
            {(slot.loadTrackingType === "KILOGRAM" || slot.loadTrackingType === "MACHINE_LEVEL") && numeric(loadInputLabel(slot.loadTrackingType, slot.loadEntryMode) ?? "Resistance", "loadValue", 0, 9999, slot.loadTrackingType === "MACHINE_LEVEL" ? 1 : 0.01)}
            {numeric("Rest seconds", "restSeconds", 0, 3600)}
            {numeric("Target RPE", "targetRpe", 1, 10, 0.5)}
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={slot.autoRest} onChange={e => patch(selection, { autoRest: e.target.checked })} />Automatic rest</label>
            <label className="space-y-1 text-sm">Progression targets<textarea className={input} maxLength={1000} value={slot.progressionTarget} onChange={e => patch(selection, { progressionTarget: e.target.value })} /></label>
            <label className="space-y-1 text-sm">Coaching notes<textarea className={input} maxLength={2000} value={slot.coachingNotes} onChange={e => patch(selection, { coachingNotes: e.target.value })} /></label>
          </div>}
        </div>;
      },
    }} />
    {picker && <ProgrammeExercisePicker catalogue={data.catalogue} selectedIds={doc.days.find(d => d.slug === picker.day)?.exercises.map(s => s.exerciseId) ?? []} replacing={picker.key ? doc.days.find(d => d.slug === picker.day)?.exercises.find(s => s.key === picker.key)?.exerciseId : undefined} onClose={() => setPicker(null)} onChoose={exercise => {
      try {
        update(picker.key ? replaceReviewExercise(doc, picker.day, picker.key, exercise, picker.all) : { ...doc, days: doc.days.map(d => d.slug === picker.day ? { ...d, exercises: [...d.exercises, defaultBuilderSlot(exercise)] } : d) });
        setPicker(null); setEditing(null);
      } catch (e) { setError(e instanceof Error ? e.message : "Unable to replace exercise"); setPicker(null); }
    }} />}
  </fieldset>;
}
