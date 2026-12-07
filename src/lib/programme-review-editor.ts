import { defaultBuilderSlot, type BuilderDocument, type BuilderProfile, type BuilderSlot } from "./programme-builder";

export type ReviewEditorData = {
  document: BuilderDocument;
  previous: BuilderDocument | null;
  catalogue: BuilderProfile[];
  profiles: Record<string, BuilderProfile>;
};

export function editReviewExercise(doc: BuilderDocument, daySlug: string, key: string, patch: Partial<BuilderSlot>, all: boolean) {
  const source = doc.days.find(d => d.slug === daySlug)?.exercises.find(e => e.key === key);
  if (!source) return doc;
  return { ...doc, days: doc.days.map(day => ({
    ...day, exercises: day.exercises.map(slot =>
      (all ? slot.exerciseId === source.exerciseId : day.slug === daySlug && slot.key === key)
        ? { ...slot, ...patch, key: slot.key, exerciseId: slot.exerciseId, exerciseRevisionId: slot.exerciseRevisionId }
        : slot),
  })) };
}

export function replaceReviewExercise(doc: BuilderDocument, daySlug: string, key: string, replacement: BuilderProfile, all: boolean) {
  const source = doc.days.find(d => d.slug === daySlug)?.exercises.find(e => e.key === key);
  if (!source) return doc;
  const targets = doc.days.filter(day => day.exercises.some(slot => all ? slot.exerciseId === source.exerciseId : day.slug === daySlug && slot.key === key));
  if (targets.some(day => day.exercises.some(slot => slot.exerciseId === replacement.id && slot.exerciseId !== source.exerciseId))) {
    throw new Error("The replacement already appears in a selected workout day.");
  }
  return { ...doc, days: doc.days.map(day => ({ ...day, exercises: day.exercises.map(slot => {
    if (!(all ? slot.exerciseId === source.exerciseId : day.slug === daySlug && slot.key === key)) return slot;
    const defaults = defaultBuilderSlot(replacement);
    const sameMeasurement = slot.measurementType === replacement.measurementType;
    const compatibleLoad = sameMeasurement && slot.loadTrackingType === replacement.loadTrackingType && slot.loadEntryMode === replacement.loadEntryMode;
    return { ...slot, exerciseId: replacement.id, exerciseRevisionId: replacement.revisionId,
      measurementType: defaults.measurementType, targetReps: sameMeasurement ? slot.targetReps : defaults.targetReps,
      targetDurationSeconds: sameMeasurement ? slot.targetDurationSeconds : defaults.targetDurationSeconds,
      loadTrackingType: defaults.loadTrackingType, loadEntryMode: defaults.loadEntryMode,
      loadValue: compatibleLoad ? slot.loadValue : null, legacyWeightKg: null };
  }) })) };
}
