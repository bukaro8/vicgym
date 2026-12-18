"use client";

import { progressionLabels, type Progression } from "@/lib/progression";
import type { SetObservation } from "@/lib/training-config";
import { Check, ChevronLeft, ChevronRight, MessageSquareText, Plus, X } from "lucide-react";
import { ExerciseCountdown } from "@/components/exercise-countdown";
import Link from "next/link";
import { useEffect, useState } from "react";

import { claimTrainingAchievement, getOfflineWorkout, putOfflineWorkout } from "@/lib/offline-db";
import { syncOfflineMutations } from "@/lib/offline-sync";
import { addSetLocally, saveSetLocally } from "@/lib/offline-workout";
import type { OfflineWorkout } from "@/lib/offline-types";
import { effortValues, effortLabel, type SetEffortValue } from "@/lib/set-effort";
import { progressionMessage } from "@/lib/progression-messages";
import { setAchievement } from "@/lib/training-achievements";
import { ExerciseInsights } from "./training-insights";
import type { TrainingInsights } from "@/lib/training-performance";
import { formatLoad, isExternalLoad, loadInputLabel, type LoadEntryModeValue, type LoadTrackingTypeValue } from "@/lib/load-tracking";
import type { RestTimerDto } from "@/server/rest-timers";

type SetRow = { observation?: SetObservation; measurementType?: "REPETITIONS" | "DURATION"; targetDurationSeconds?: number | null; actualDurationSeconds?: number | null; effort?: SetEffortValue | null; id: string; setNumber: number; targetReps: number; actualReps: number | null; weightKg: number | null; loadValue?: number | null; loadTrackingType?: LoadTrackingTypeValue | null; loadEntryMode?: LoadEntryModeValue | null; completedAt: string | null; notes?: string | null };
type EditableSet = SetRow & { repsInput: string; weightInput: string; notesInput: string; dirty: boolean; saving: boolean };

function editableSet(set: SetRow): EditableSet {
  const value = (set.loadTrackingType ?? null) === null ? set.weightKg : (set.loadValue ?? null);
  return { ...set, loadValue: set.loadValue ?? null, loadTrackingType: set.loadTrackingType ?? null, repsInput: String(set.measurementType === "DURATION" ? set.actualDurationSeconds ?? set.targetDurationSeconds ?? 30 : set.actualReps ?? set.targetReps), weightInput: value === null ? "" : String(value), notesInput: set.notes ?? "", dirty: false, saving: false };
}

function compactPrevious(performance: string[] | undefined, setNumber: number): string {
  const previous = performance?.find((entry) => entry.startsWith(`Set ${setNumber}:`));
  return previous?.replace(/^Set \d+:\s*/, "").replace(" kg per dumbbell", " kg/DB") ?? "—";
}

export function ActiveExercise({ sessionId, exerciseSessionId, initialSets, loadTrackingType: suppliedLoadTrackingType, loadEntryMode: suppliedLoadEntryMode, repMode, previousId, nextId, offlineSnapshot, previousPerformance, insights, progression, deload, exerciseName, exerciseId, autoRest, onAchievement, onSetSaved, showNavigation = true }: Readonly<{ sessionId: string; exerciseSessionId: string; initialSets: SetRow[]; repMode?:"TOTAL"|"PER_SIDE"; loadTrackingType?: LoadTrackingTypeValue | null; loadEntryMode?: LoadEntryModeValue | null; previousId: string | null; nextId: string | null; offlineSnapshot?: OfflineWorkout; previousPerformance?: string[]; insights?: TrainingInsights; progression?: Progression; deload?: boolean; exerciseName?: string; exerciseId?: string; autoRest?: boolean; onAchievement?: (reward: {label:string;key:string})=>void; onSetSaved?: (newlyCompleted: boolean) => void; showNavigation?: boolean }>) {
  const loadTrackingType = suppliedLoadTrackingType ?? initialSets[0]?.loadTrackingType ?? null;
  const loadEntryMode = suppliedLoadEntryMode ?? initialSets[0]?.loadEntryMode ?? null;
  const [sets, setSets] = useState<EditableSet[]>(() => initialSets.map(editableSet));
  const [notesOpen, setNotesOpen] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [observation, setObservation] = useState<SetObservation>({kind:"WORKING",rir:null,discomfort:null});
  const [restOverride,setRestOverride] = useState<number>();
  const [accepted,setAccepted] = useState<number[]>([]);
  const [ratingSetId, setRatingSetId] = useState<string | null>(null);

  useEffect(() => { void getOfflineWorkout(sessionId).then((workout) => { const local = workout?.exercises.find((exercise) => exercise.id === exerciseSessionId); if (local) setSets(local.sets.map(editableSet)); }).catch(() => undefined); }, [exerciseSessionId, sessionId]);

  function change(id: string, field: "repsInput" | "weightInput" | "notesInput", value: string) { setSets((current) => current.map((set) => set.id === id ? { ...set, [field]: value, dirty: true } : set)); }
  async function ensureLocalSnapshot() { if (!await getOfflineWorkout(sessionId) && offlineSnapshot) await putOfflineWorkout(offlineSnapshot); }
  async function save(id: string, effortOverride?: SetEffortValue | null) {
    const row = sets.find((set) => set.id === id); if (!row || row.saving) return;
    const effort = effortOverride === undefined ? row.effort ?? null : effortOverride;
    const newlyCompleted = !row.completedAt;
    setError(""); setSets((current) => current.map((set) => set.id === id ? { ...set, effort, saving: true } : set));
    try {
      await ensureLocalSnapshot();
      const data = await saveSetLocally({ sessionId, exerciseSessionId, setId: id, actualDurationSeconds: row.measurementType === "DURATION" ? Number(row.repsInput) : null, actualReps: row.measurementType === "DURATION" ? null : Number(row.repsInput), loadValue: row.weightInput === "" ? null : Number(row.weightInput), completed: true, restOverride: observation.discomfort && observation.discomfort !== "NONE" ? undefined : restOverride, notes: row.notesInput, effort, observation: {...observation,deload:deload || undefined} });
      setSets((current) => current.map((set) => set.id === id ? { ...editableSet(data.set), saving: false } : set));
      setRatingSetId(null);
      if (data.timer) window.dispatchEvent(new CustomEvent<{ timer: RestTimerDto }>("vicgym:timer-started", { detail: { timer: data.timer } }));
      if (newlyCompleted) {
        setRestOverride(undefined);
        const reward = hasDiscomfort ? null : setAchievement(data.set,{insights,loadTrackingType});
        if (reward) {
          const key = reward.type.startsWith("consistent-") ? `exercise:${exerciseId ?? exerciseSessionId}:${reward.type}` : `${sessionId}:${exerciseSessionId}:${reward.type}`;
          void claimTrainingAchievement(key).then(first=>{if(first)onAchievement?.({label:reward.label,key});}).catch(()=>undefined);
        }
      }
      onSetSaved?.(newlyCompleted);
      void syncOfflineMutations();
    } catch (value) { setError(value instanceof Error ? value.message : "Set could not be saved"); setSets((current) => current.map((set) => set.id === id ? { ...set, saving: false } : set)); }
  }
  async function addSet() {
    setAdding(true); setError("");
    try { await ensureLocalSnapshot(); const set = await addSetLocally(sessionId, exerciseSessionId); setSets((current) => [...current, editableSet(set)]); void syncOfflineMutations(); }
    catch (value) { setError(value instanceof Error ? value.message : "Set could not be added"); } finally { setAdding(false); }
  }
  const timed = sets[0]?.measurementType === "DURATION";
  const loadLabel = loadInputLabel(loadTrackingType, loadEntryMode);
  const showLoad = isExternalLoad(loadTrackingType) && loadLabel !== null;
  const loadHeading = loadTrackingType === "MACHINE_LEVEL" ? "LEVEL" : loadEntryMode === "ADDITIONAL_WEIGHT" ? "ADDED KG" : loadEntryMode === "PER_DUMBBELL" ? "KG/DB" : "KG";
  const columns = showLoad ? "2rem minmax(0,1fr) 2.75rem 2.75rem 4.5rem" : "2rem minmax(0,1fr) 2.75rem 4.5rem";
  const ratingSet = sets.find((set) => set.id === ratingSetId);
  const effortDescriptions: Record<SetEffortValue, string> = { EASY: "Could have done several more reps", MODERATE: "Challenging but controlled", HARD: "Very difficult with good form" };
  const inputClass = "h-10 w-full min-w-0 rounded-lg border bg-white px-0.5 text-center text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
  function offlineNavigation(event: React.MouseEvent<HTMLAnchorElement>, target: string) { if (navigator.onLine) return; event.preventDefault(); window.location.assign(target); }

  const hasDiscomfort=sets.some(set=>set.completedAt && set.observation?.discomfort && set.observation.discomfort!=="NONE");
  const currentGuidance = progression?.exposures !== undefined ? progression : undefined;
  const guidance=hasDiscomfort && currentGuidance
    ? {...currentGuidance,recoveryReason:"Discomfort was recorded in this workout. Pause progression for this exercise.",sets:[],rest:null}
    : currentGuidance;
  const suggestion = guidance?.sets.find(s=>sets.some(row=>row.setNumber===s.number && !row.completedAt && !row.saving));
  const holding = !!guidance?.recoveryReason;
  const category = holding ? "maintain" : suggestion?.category === "maintain" && guidance?.rest ? "rest" : suggestion?.category ?? guidance?.category ?? "insufficient";
  const messageCategory = currentGuidance?.rest && currentGuidance.sets.every(s=>s.category==="maintain") ? "rest" :
    currentGuidance?.sets.find(s=>s.applicable)?.category ?? currentGuidance?.category ?? "insufficient";
  const displayWork = (value:number) => timed ? `${value}s` : `${value} reps${repMode==="PER_SIDE"?" per side":""}`;
  const displayLoad = (value:number|null) => showLoad ? `${formatLoad(loadTrackingType,loadEntryMode,value,{blank:"—"})} · ` : "";
  function accept(suggestion: Progression["sets"][number]) {
    if(holding || !suggestion.applicable) return;
    setSets(current=>current.map(row=>row.setNumber===suggestion.number && !row.completedAt && !row.saving ? {
      ...row,repsInput:String(suggestion.work),weightInput:suggestion.load===null ? "" : String(suggestion.load),dirty:true,
    }:row));
    setAccepted(current=>[...current,suggestion.number]);
  }
  const logged = sets.filter(set => set.completedAt);
  const entered = logged.length === 0;
  const resistance = (entered ? sets : logged).flatMap(set => {
    const value = entered ? set.weightInput : loadTrackingType === null ? set.weightKg : set.loadValue;
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? [Number(value)] : [];
  });
  return <>
    <div className="mt-3 min-w-0">
      <div className="mb-3 space-y-2 rounded-2xl border bg-accent/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">{progressionLabels[category]}</p>
          <ExerciseInsights progression={guidance} onAccept={accept}
            eligibleSets={sets.filter(s=>!s.completedAt && !s.saving).map(s=>s.setNumber)} data={insights} name={exerciseName} type={loadTrackingType} mode={loadEntryMode}
            timed={!!timed} perSide={repMode==="PER_SIDE"} currentLoad={resistance.length ? Math.max(...resistance) : null} entered={entered}/>
        </div>
        {insights?.latest && <p className="text-xs text-muted-foreground">Last top set · {displayLoad(insights.latest.load)}{displayWork(insights.latest.work)}</p>}
        {suggestion?.applicable && !holding && <p className="text-sm font-semibold">Suggested set {suggestion.number} · {displayLoad(suggestion.load)}{displayWork(suggestion.work)}</p>}
        <p className="text-sm">{guidance?.recoveryReason ?? suggestion?.reason ?? (guidance?.exposures===3 ? "Review your recorded sets in Insights." : "Three comparable completed workouts are needed for a suggestion.")}</p>
        {!holding && (messageCategory!=="weight" || category==="weight") && <p className="text-xs text-muted-foreground">{progressionMessage(messageCategory,`${sessionId}:${exerciseSessionId}`)}</p>}
        <div className="flex flex-wrap gap-2">
          {suggestion?.applicable && !holding && <button type="button" className="min-h-11 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60" disabled={accepted.includes(suggestion.number)} onClick={()=>accept(suggestion)}>
            {accepted.includes(suggestion.number) ? "Suggestion applied" : "Use suggestion"}
          </button>}
          {!!guidance?.rest && autoRest && !holding && sets.some(set=>!set.completedAt) && <button type="button" className="min-h-11 rounded-xl border px-3 text-sm font-semibold" disabled={restOverride!==undefined} onClick={()=>setRestOverride(guidance.rest!)}>
            {restOverride!==undefined ? "Rest set for next timer" : `Use ${guidance.rest}s for next rest`}
          </button>}
        </div>
      </div>
      <div className="grid items-center gap-0.5 px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: columns }}><span>Set</span><span>Previous</span>{showLoad && <span title={loadLabel ?? undefined} className="text-center">{loadHeading}</span>}<span className="text-center">{timed ? "Seconds" : repMode==="PER_SIDE"?"Reps per side":"Reps"}</span><span className="text-center">Complete</span></div>
      <div className="space-y-1.5">{sets.map((set) => {
        const matched = insights?.last?.sets.find(record => record.number === set.setNumber);
        const previous = currentGuidance ? matched
          ? `${displayLoad(matched.load).replace(" kg per dumbbell", " kg/DB")}${displayWork(matched.work)}`
          : "—" : compactPrevious(previousPerformance, set.setNumber);
        return <div key={set.id} className={`rounded-xl border px-1 py-1.5 ${set.completedAt ? "border-primary/25 bg-accent/45" : "bg-background"}`}>
          <div className="grid min-w-0 items-center gap-0.5" style={{ gridTemplateColumns: columns }}>
            <div className="flex min-w-0 flex-col items-center gap-0.5"><span className={`text-xs font-semibold tabular-nums ${set.completedAt ? "text-primary" : ""}`}>{set.setNumber}</span><button type="button" aria-label={`Set ${set.setNumber} notes`} title={set.notesInput ? "Edit set notes" : "Add set notes"} aria-expanded={Boolean(notesOpen[set.id])} onClick={() => setNotesOpen((current) => ({ ...current, [set.id]: !current[set.id] }))} className={`grid size-7 place-items-center rounded-md ${set.notesInput ? "text-primary" : "text-muted-foreground"}`}><MessageSquareText className="size-4"/></button></div>
            <span title={previous} className="min-w-0 break-words text-[11px] leading-tight text-muted-foreground">{previous}</span>
            {showLoad && <input aria-label={`Set ${set.setNumber} ${loadLabel?.toLowerCase()}`} inputMode={loadTrackingType === "MACHINE_LEVEL" ? "numeric" : "decimal"} min="0" type="number" step={loadTrackingType === "MACHINE_LEVEL" ? "1" : "0.25"} value={set.weightInput} onChange={(event) => change(set.id, "weightInput", event.target.value)} className={inputClass}/>}
            <input aria-label={`Set ${set.setNumber} ${timed ? "seconds" : repMode==="PER_SIDE"?"reps per side":"reps"}`} inputMode="numeric" min="0" type="number" value={set.repsInput} onChange={(event) => change(set.id, "repsInput", event.target.value)} className={inputClass}/>
            <button type="button" aria-label={set.completedAt ? `Edit set ${set.setNumber} effort` : `Complete set ${set.setNumber}`} title={set.completedAt ? "Review set and effort" : "Complete set"} disabled={set.saving || !set.repsInput} onClick={() => { setError(""); setObservation(set.observation ?? {kind:"WORKING",rir:null,discomfort:null}); setRatingSetId(set.id); }} className={`grid h-10 w-full place-items-center rounded-lg border text-xs font-semibold disabled:opacity-50 ${set.completedAt ? "border-primary bg-primary text-white" : "border-primary/40 bg-white text-primary"}`}>{set.saving ? "…" : <Check className="size-5"/>}</button>
          </div>
          {timed && !set.completedAt && <ExerciseCountdown setId={set.id} seconds={set.targetDurationSeconds ?? 30} onRecorded={(value) => change(set.id, "repsInput", String(value))}/>}
          {notesOpen[set.id] && <label className="mt-1.5 block text-xs font-medium text-muted-foreground">Set {set.setNumber} notes<input aria-label={`Set ${set.setNumber} notes input`} value={set.notesInput} onChange={(event) => change(set.id, "notesInput", event.target.value)} maxLength={500} placeholder="Add a brief set note" className="mt-1 h-10 w-full rounded-lg border bg-white px-3 text-sm text-foreground outline-none focus:border-primary"/></label>}
        </div>;
      })}</div>
    </div>
    <button type="button" disabled={adding} onClick={() => void addSet()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold"><Plus className="size-4"/>{adding ? "Adding…" : "Add set"}</button>{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {ratingSet && <div className="fixed inset-0 z-[70] grid place-items-center bg-foreground/55 p-4 backdrop-blur-sm" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="effort-title" className="max-h-[90dvh] w-full max-w-sm overflow-auto rounded-3xl bg-card p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 id="effort-title" className="text-lg font-semibold">Set {ratingSet.setNumber} effort</h2><p className="mt-1 text-sm text-muted-foreground">How did that set feel? Muscular effort is optional.</p></div><button type="button" aria-label="Close effort rating" disabled={ratingSet.saving} onClick={() => setRatingSetId(null)} className="grid size-10 shrink-0 place-items-center rounded-full bg-muted"><X className="size-5"/></button></div><div className="mt-3 grid grid-cols-2 gap-2 text-sm">
      <label className="grid gap-1">Set type<select className="min-h-11 rounded-lg border px-2" value={observation.kind} onChange={e=>setObservation({...observation,kind:e.target.value as SetObservation["kind"]})}><option value="WORKING">Working</option><option value="WARMUP">Warm-up</option></select></label>
      {!timed && <label className="grid gap-1">Reps in reserve<select className="min-h-11 rounded-lg border px-2" value={observation.rir ?? ""} onChange={e=>setObservation({...observation,rir:e.target.value===""?null:Number(e.target.value)})}><option value="">Not rated</option>{Array.from({length:11},(_,i)=><option key={i}>{i}</option>)}</select></label>}
      <label className="col-span-2 grid gap-1">Discomfort<select className="min-h-11 rounded-lg border px-2" value={observation.discomfort ?? ""} onChange={e=>setObservation({...observation,discomfort:(e.target.value || null) as SetObservation["discomfort"]})}><option value="">Not reported</option><option value="NONE">None</option><option value="MUSCULAR">Muscular discomfort</option><option value="JOINT">Joint pain or discomfort</option><option value="OTHER">Other pain or discomfort</option></select></label>
    </div><div className="mt-4 space-y-2">{effortValues.map((effort) => <button key={effort} type="button" aria-label={effortLabel[effort]} aria-pressed={ratingSet.effort === effort} disabled={ratingSet.saving} onClick={() => void save(ratingSet.id, effort)} className={`w-full rounded-2xl border px-4 py-3 text-left disabled:opacity-50 ${ratingSet.effort === effort ? "border-primary bg-accent" : "bg-white"}`}><span className="block text-base font-semibold">{effortLabel[effort]}</span><span className="mt-0.5 block text-xs text-muted-foreground">{effortDescriptions[effort]}</span></button>)}</div><button type="button" disabled={ratingSet.saving} onClick={() => void save(ratingSet.id, null)} className="mt-3 min-h-11 w-full rounded-xl border bg-white px-4 text-sm font-semibold disabled:opacity-50">{ratingSet.effort ? "Clear rating" : "Skip — no rating"}</button>{error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}</section></div>}
    {showNavigation && <nav className="mt-6 grid grid-cols-2 gap-3" aria-label="Exercise navigation">{previousId ? <Link onClick={(event) => offlineNavigation(event, `/offline/workout/${sessionId}/${previousId}`)} href={`/workouts/${sessionId}/exercises/${previousId}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border bg-card font-semibold"><ChevronLeft/>Previous</Link> : <span className="inline-flex min-h-12 items-center justify-center rounded-2xl border bg-muted text-muted-foreground">First exercise</span>}{nextId ? <Link onClick={(event) => offlineNavigation(event, `/offline/workout/${sessionId}/${nextId}`)} href={`/workouts/${sessionId}/exercises/${nextId}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-foreground text-white font-semibold">Next<ChevronRight/></Link> : <Link onClick={(event) => offlineNavigation(event, `/offline/finish/${sessionId}`)} href={`/workouts/${sessionId}/finish`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary text-white font-semibold">Review finish<ChevronRight/></Link>}</nav>}
  </>;
}
