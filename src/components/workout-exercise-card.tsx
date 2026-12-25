"use client";

import { MemberExerciseActions } from "./member-exercise-actions";
import { useState } from "react";
import { TrainingAchievement } from "./training-achievement";
import { ExerciseThumbnail } from "./exercise-thumbnail";
import { measurementLabel } from "@/lib/exercise-measurement";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { ExerciseMediaViewer } from "@/components/exercise-media-viewer";
import { PrescriptionGuidance } from "./prescription-guidance";
import { ActiveExercise } from "@/components/active-exercise";
import type { OfflineExercise } from "@/lib/offline-types";

export function WorkoutExerciseCard({ versionId, daySlug, sessionId, exercise, expanded, onToggle, onSetSaved }: Readonly<{ versionId?: string; daySlug?: string; sessionId: string; exercise: OfflineExercise; expanded: boolean; onToggle: () => void; onSetSaved: (newlyCompleted: boolean) => void }>) {
  const [dirty,setDirty] = useState(false);
  const [award, setAward] = useState<{label:string;key:string}>();
  const individualTargets = exercise.sets.some(set => set.setNumber <= exercise.plannedSets &&
    (exercise.measurementType === "DURATION" ? set.targetDurationSeconds !== exercise.targetDurationSeconds : set.targetReps !== exercise.targetReps));
  const completed = exercise.sets.filter((set) => set.completedAt).length;
  const finished = exercise.plannedSets > 0 && completed >= exercise.plannedSets && completed === exercise.sets.length;
  const details = `/exercises/${exercise.slug}?workout=${encodeURIComponent(sessionId)}`;
  return <article aria-label={exercise.name} className={`overflow-hidden rounded-2xl border shadow-sm ${finished ? "border-primary/35 bg-accent/70" : "bg-card"}`}>
    <div className="flex items-center gap-3 p-3 sm:p-4">
      <Link href={details} aria-label={`View ${exercise.name} details`} className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-white">
        <ExerciseThumbnail path={exercise.imagePath} name={exercise.name} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={details} className="font-semibold leading-tight hover:underline">{exercise.name}</Link>
        <p className="mt-1 text-xs text-muted-foreground">{exercise.plannedSets} {individualTargets ? "sets with individual targets" : `× ${measurementLabel(exercise)}`} · Rest {exercise.restSeconds}s · {exercise.autoRest ? "Auto rest" : "Manual rest"}</p>
        <p className="mt-1 text-xs font-medium text-primary">{finished ? "Completed" : `${completed}/${exercise.sets.length} sets complete`}{exercise.isAdHoc ? " · Extra exercise" : ""}</p>
      </div>
      {!exercise.isAdHoc && versionId && daySlug && <MemberExerciseActions inWorkout workoutId={sessionId} currentExerciseSessionId={completed===0?exercise.id:undefined} currentDirty={dirty} versionId={versionId} daySlug={daySlug} exerciseId={exercise.exerciseId} name={exercise.name}/>}
    </div>
    {award && <div className="px-3 pb-3"><TrainingAchievement key={award.key} label={award.label}/></div>}
    <button type="button" aria-expanded={expanded} aria-controls={`logging-${exercise.id}`} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between border-t px-4 text-sm font-semibold text-primary">
      {expanded ? "Hide sets" : "Log sets"}<ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`}/>
    </button>
    {/* Keep the editor mounted so collapsing never discards unfinished inputs. */}
    <div id={`logging-${exercise.id}`} hidden={!expanded} className="border-t px-3 pb-4 sm:px-4">
      {exercise.videoPath && <ExerciseMediaViewer image={exercise.imagePath ? { storagePath: exercise.imagePath, altText: exercise.name } : null} videoPath={exercise.videoPath} active={expanded} />}
      <PrescriptionGuidance exercise={exercise}/>{exercise.repMode==="PER_SIDE"&&<p className="my-3 text-sm text-muted-foreground">Record repetitions for each leg/side, not their combined total. One logged set includes both sides.</p>}{exercise.loadEntryMode==="ADDITIONAL_WEIGHT"&&<p className="my-3 text-sm text-muted-foreground">Record only the added kilograms. Do not enter or convert the fixed machine setting.</p>}<ActiveExercise onDirtyChange={setDirty} onAchievement={setAward} autoRest={exercise.autoRest} exerciseId={exercise.exerciseId} guidancePreference={exercise.guidance} exerciseName={exercise.name} insights={exercise.insights} progression={exercise.progression} progressionEvidence={exercise.progressionEvidence} deload={exercise.deload} repMode={exercise.repMode} sessionId={sessionId} exerciseSessionId={exercise.id} loadTrackingType={exercise.loadTrackingType} loadEntryMode={exercise.loadEntryMode} initialSets={exercise.sets} previousPerformance={exercise.previousPerformance} onSetSaved={onSetSaved} previousId={null} nextId={null} showNavigation={false}/>
    </div>
  </article>;
}
