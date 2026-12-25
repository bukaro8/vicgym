"use client";

import { progressionLabels, recommendProgression, type Progression, type ProgressionEvidence } from "@/lib/progression";
import type { SetObservation } from "@/lib/training-config";
import { Check, ChevronLeft, ChevronRight, MessageSquareText, Plus, X, Smile, Minus, Flame } from "lucide-react";
import { ExerciseCountdown } from "@/components/exercise-countdown";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { claimTrainingAchievement, getOfflineWorkout, putOfflineWorkout, updateOfflineWorkout } from "@/lib/offline-db";
import { syncOfflineMutations } from "@/lib/offline-sync";
import { addSetLocally, saveSetLocally } from "@/lib/offline-workout";
import type { OfflineWorkout } from "@/lib/offline-types";
import { effortLabel, type SetEffortValue } from "@/lib/set-effort";
import { progressionMessage } from "@/lib/progression-messages";
import { progressionAfterExercise } from "@/lib/workout-progression";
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

export function ActiveExercise({ sessionId, exerciseSessionId, initialSets, loadTrackingType: suppliedLoadTrackingType, loadEntryMode: suppliedLoadEntryMode, repMode, previousId, nextId, offlineSnapshot, previousPerformance, insights, progression, progressionEvidence, deload, exerciseName, exerciseId, guidancePreference, autoRest, onDirtyChange, onAchievement, onSetSaved, showNavigation = true }: Readonly<{ sessionId: string; exerciseSessionId: string; initialSets: SetRow[]; repMode?:"TOTAL"|"PER_SIDE"; loadTrackingType?: LoadTrackingTypeValue | null; loadEntryMode?: LoadEntryModeValue | null; previousId: string | null; nextId: string | null; offlineSnapshot?: OfflineWorkout; previousPerformance?: string[]; insights?: TrainingInsights; progression?: Progression; progressionEvidence?: ProgressionEvidence; deload?: boolean; exerciseName?: string; exerciseId?: string; guidancePreference?: {hold:boolean;notes:string}; autoRest?: boolean; onDirtyChange?: (dirty:boolean)=>void; onAchievement?: (reward: {label:string;key:string})=>void; onSetSaved?: (newlyCompleted: boolean) => void; showNavigation?: boolean }>) {
  const loadTrackingType = suppliedLoadTrackingType ?? initialSets[0]?.loadTrackingType ?? null;
  const loadEntryMode = suppliedLoadEntryMode ?? initialSets[0]?.loadEntryMode ?? null;
  const [sets, setSets] = useState<EditableSet[]>(() => initialSets.map(editableSet));
  const [preference,setPreference] = useState(guidancePreference ?? {hold:false,notes:""});
  const [guidanceStatus,setGuidanceStatus] = useState("");
  const [notesOpen, setNotesOpen] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [restOverride,setRestOverride] = useState<number>();
  const [accepted,setAccepted] = useState<number[]>([]);
  const [ratingSetId, setRatingSetId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getOfflineWorkout(sessionId).then((workout) => {
      const local = workout?.exercises.find((exercise) => exercise.id === exerciseSessionId);
      if (active && local) setSets((current) => current.some((row) => row.dirty || row.saving) ? current : local.sets.map(editableSet));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [exerciseSessionId, sessionId]);

  useEffect(()=>{onDirtyChange?.(sets.some(set=>set.dirty||set.saving));},[sets,onDirtyChange]);

  function change(id: string, field: "repsInput" | "weightInput" | "notesInput", value: string) { setSets((current) => current.map((set) => set.id === id ? { ...set, [field]: value, dirty: true } : set)); }
  async function ensureLocalSnapshot() { if (!await getOfflineWorkout(sessionId) && offlineSnapshot) await putOfflineWorkout(offlineSnapshot); }
  async function save(id: string, effortOverride?: SetEffortValue | null) {
    const row = sets.find((set) => set.id === id); if (!row || row.saving) return;
    const effort = effortOverride === undefined ? row.effort ?? null : effortOverride;
    const newlyCompleted = !row.completedAt;
    setRatingSetId(null);
    setError(""); setSets((current) => current.map((set) => set.id === id ? { ...set, effort, saving: true } : set));
    try {
      await ensureLocalSnapshot();
      const data = await saveSetLocally({ sessionId, exerciseSessionId, setId: id, actualDurationSeconds: row.measurementType === "DURATION" ? Number(row.repsInput) : null, actualReps: row.measurementType === "DURATION" ? null : Number(row.repsInput), loadValue: row.weightInput === "" ? null : Number(row.weightInput), completed: true, restOverride: row.observation?.discomfort && row.observation.discomfort !== "NONE" ? undefined : restOverride, notes: row.notesInput, effort, observation: {...(row.observation ?? {kind:"WORKING",rir:null,discomfort:null}),deload:deload || row.observation?.deload} });
      setSets((current) => current.map((set) => set.id === id ? { ...editableSet(data.set), saving: false } : set));
      setRatingSetId(null);
      if (data.timer) window.dispatchEvent(new CustomEvent<{ timer: RestTimerDto }>("vicgym:timer-started", { detail: { timer: data.timer } }));
      if (newlyCompleted) {
        setRestOverride(undefined);
        const reward = hasDiscomfort || data.set.observation?.kind === "WARMUP" ? null : setAchievement(data.set,{insights,loadTrackingType});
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
  const inputClass = "h-10 w-full min-w-0 rounded-lg border bg-background px-0.5 text-center text-sm tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
  function offlineNavigation(event: React.MouseEvent<HTMLAnchorElement>, target: string) { if (navigator.onLine) return; event.preventDefault(); window.location.assign(target); }

  const hasDiscomfort=sets.some(set=>set.completedAt && set.observation?.discomfort && set.observation.discomfort!=="NONE");
  const currentGuidance = progressionEvidence
    ? recommendProgression(progressionEvidence.history, progressionEvidence.config, progressionEvidence.settings, {
        ...progressionEvidence.input, holdWeight: preference.hold,
      })
    : progression?.exposures !== undefined ? progression : undefined;
  const nextExposure = progressionEvidence && progressionAfterExercise(progressionEvidence, sets, preference.hold);
  const guidance=hasDiscomfort && currentGuidance
    ? {...currentGuidance,recoveryReason:"Discomfort was recorded in this workout. Pause progression for this exercise.",sets:[],rest:null}
    : currentGuidance;
  const remaining = guidance?.sets.filter((suggestion) => sets.some((row) =>
    row.setNumber === suggestion.number && !row.completedAt && !row.saving));
  const nextSuggestion = remaining?.find((suggestion) => suggestion.applicable &&
    (!preference.hold || suggestion.category !== "weight") && sets.some((row) =>
      row.setNumber === suggestion.number && !row.dirty &&
      (Number(row.repsInput) !== suggestion.work ||
        (row.weightInput === "" ? null : Number(row.weightInput)) !== suggestion.load)))
    ?? remaining?.[0];
  const suggestion = preference.hold && nextSuggestion?.category === "weight" ? undefined : nextSuggestion;
  async function savePreference(next:{hold:boolean;notes:string}) {
    if (!exerciseId) return;
    setGuidanceStatus("Saving…");
    try {
      const response=await fetch("/api/training/settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"guidance",guidance:{exerciseId,...next}})});
      if(!response.ok) throw new Error();
      setPreference(next);setGuidanceStatus("Saved.");
      await updateOfflineWorkout(sessionId,w=>({...w,exercises:w.exercises.map(e=>e.id===exerciseSessionId?{...e,guidance:next}:e)}));
    } catch {setGuidanceStatus("Could not save. Reconnect and try again.");}
  }
  const holding = !!guidance?.recoveryReason;
  const weightHeld = nextSuggestion?.category === "weight" && preference.hold;
  const editedSuggestion = suggestion && sets.some(row => row.setNumber === suggestion.number && row.dirty);
  const category = holding ? "maintain" : suggestion?.category === "maintain" && guidance?.rest ? "rest" : suggestion?.category ?? guidance?.category ?? "insufficient";
  const messageCategory = currentGuidance?.rest && currentGuidance.sets.every(s=>s.category==="maintain") ? "rest" :
    currentGuidance?.sets.find(s=>s.applicable)?.category ?? currentGuidance?.category ?? "insufficient";
  const displayWork = (value:number) => timed ? `${value}s` : `${value} reps${repMode==="PER_SIDE"?" per side":""}`;
  const displayLoad = (value:number|null) => showLoad ? `${formatLoad(loadTrackingType,loadEntryMode,value,{blank:"—"})} · ` : "";
  function accept(suggestion: Progression["sets"][number]) {
    if(holding || editedSuggestion || !suggestion.applicable || (preference.hold && suggestion.category==="weight")) return;
    setSets(current=>current.map(row=>row.setNumber===suggestion.number && !row.completedAt && !row.saving && !row.dirty ? {
      ...row,repsInput:String(suggestion.work),weightInput:suggestion.load===null ? "" : String(suggestion.load),dirty:true,
    }:row));
    setAccepted(current=>[...current,suggestion.number]);
  }
  const tone = holding || weightHeld ? "border-red-300 bg-red-50 text-red-950" : category==="weight" || category==="reps" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : category==="rest" || category==="reduce" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-border bg-muted text-foreground";
  return <>
    <div className="mt-3 min-w-0">
      <div className="mb-2 flex justify-end"><ExerciseInsights data={insights} name={exerciseName} type={loadTrackingType} mode={loadEntryMode}
        timed={!!timed} perSide={repMode==="PER_SIDE"} message={!holding ? progressionMessage("maintain",`${sessionId}:${exerciseSessionId}`) : undefined}/></div>
      {guidance?.reviewReason && !holding && <p className="mb-2 text-xs text-muted-foreground">{guidance.reviewReason}</p>}
      {nextExposure && <details className="mb-2 rounded-xl border bg-muted px-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">Next exposure after recovery</summary>
        <div className="space-y-2 pb-3">
          {nextExposure.recoveryReason && <p>{nextExposure.recoveryReason}</p>}
          <ul className="space-y-1">
            {nextExposure.sets.map((set) => <li key={set.number}>Set {set.number} · {displayLoad(set.load)}{displayWork(set.work)}{set.applicable ? ` · ${set.decision}` : ""}</li>)}
          </ul>
        </div>
      </details>}
      {!nextExposure && (holding || weightHeld || suggestion || (guidance?.rest && autoRest)) && <details className={`mb-2 rounded-xl border px-3 text-sm ${tone}`}>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">{holding ? guidance?.recoveryReason : weightHeld ? "Weight progression held" : progressionLabels[category]}</summary>
        <div className="space-y-2 pb-3">
        {insights?.latest && <p className="text-xs opacity-80">Last top set · {displayLoad(insights.latest.load)}{displayWork(insights.latest.work)}</p>}
        {suggestion?.applicable && !holding && <p className="text-sm font-semibold">Suggested set {suggestion.number} · {displayLoad(suggestion.load)}{displayWork(suggestion.work)}</p>}
        <p className="text-sm">{guidance?.baselineBlocked
          ? "New sets use the programme starting targets while this restriction is in effect."
          : holding ? "Previously demonstrated starting targets stay available. Increases are paused."
            : (weightHeld ? "Weight progression is held in your exercise preferences." : suggestion?.reason) ?? "Review your recorded sets in Insights."}</p>
        {preference.hold && <p className="text-xs opacity-80">Weight increases are paused. Rep targets can still progress at the established load.</p>}
        {!holding && (messageCategory!=="weight" || category==="weight") && <p className="text-xs opacity-80">{progressionMessage(messageCategory,`${sessionId}:${exerciseSessionId}`)}</p>}
        <div className="flex flex-wrap gap-2">
          {suggestion?.applicable && !holding && <button type="button" className="min-h-11 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60" disabled={!!editedSuggestion} onClick={()=>accept(suggestion)}>
            {accepted.includes(suggestion.number) ? "Suggestion applied" : editedSuggestion ? "Set edited manually" : "Use suggestion"}
          </button>}
          {!!guidance?.rest && autoRest && !holding && sets.some(set=>!set.completedAt) && <button type="button" className="min-h-11 rounded-xl border px-3 text-sm font-semibold" disabled={restOverride!==undefined} onClick={()=>setRestOverride(guidance.rest!)}>
            {restOverride!==undefined ? "Rest set for next timer" : `Use ${guidance.rest}s for next rest`}
          </button>}
        </div>
        </div>
      </details>}
      <div className="grid items-center gap-0.5 px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" style={{ gridTemplateColumns: columns }}><span>Set</span><span>Previous</span>{showLoad && <span title={loadLabel ?? undefined} className="text-center">{loadHeading}</span>}<span className="text-center">{timed ? "Seconds" : repMode==="PER_SIDE"?"Reps per side":"Reps"}</span><span className="text-center">Complete</span></div>
      <div className="space-y-1.5">{sets.map((set) => {
        const matched = insights?.last?.sets.find(record => record.number === set.setNumber);
        const previous = matched
          ? `${displayLoad(matched.load).replace(" kg per dumbbell", " kg/DB")}${displayWork(matched.work)}`
          : compactPrevious(previousPerformance, set.setNumber);
        return <div key={set.id} className={`rounded-xl border px-1 py-1.5 ${set.completedAt ? "border-primary/25 bg-accent/45" : "bg-background"}`}>
          <div className="grid min-w-0 items-center gap-0.5" style={{ gridTemplateColumns: columns }}>
            <div className="flex min-w-0 flex-col items-center gap-0.5"><span className={`text-xs font-semibold tabular-nums ${set.completedAt ? "text-primary" : ""}`}>{set.setNumber}</span><button type="button" aria-label={`Set ${set.setNumber} notes`} title={set.notesInput ? "Edit set notes" : "Add set notes"} aria-expanded={Boolean(notesOpen[set.id])} onClick={() => setNotesOpen((current) => ({ ...current, [set.id]: !current[set.id] }))} className={`grid size-7 place-items-center rounded-md ${set.notesInput ? "text-primary" : "text-muted-foreground"}`}><MessageSquareText className="size-4"/></button></div>
            <span title={previous} className="min-w-0 break-words text-[11px] leading-tight text-muted-foreground">{previous}</span>
            {showLoad && <input aria-label={`Set ${set.setNumber} ${loadLabel?.toLowerCase()}`} inputMode={loadTrackingType === "MACHINE_LEVEL" ? "numeric" : "decimal"} min="0" type="number" step={loadTrackingType === "MACHINE_LEVEL" ? "1" : "0.25"} value={set.weightInput} onChange={(event) => change(set.id, "weightInput", event.target.value)} className={inputClass}/>}
            <input title={`Target: ${timed ? set.targetDurationSeconds : set.targetReps}`} aria-label={`Set ${set.setNumber} ${timed ? "seconds" : repMode==="PER_SIDE"?"reps per side":"reps"}`} inputMode="numeric" min="0" type="number" value={set.repsInput} onChange={(event) => change(set.id, "repsInput", event.target.value)} className={inputClass}/>
            <button type="button" aria-label={set.completedAt ? `Edit set ${set.setNumber} effort` : `Complete set ${set.setNumber}`} title={set.completedAt ? "Review set and effort" : "Complete set"} disabled={set.saving || !set.repsInput} onClick={() => { setError(""); if (set.observation?.kind === "WARMUP") void save(set.id, null); else setRatingSetId(set.id); }} className={`grid h-10 w-full place-items-center rounded-lg border text-xs font-semibold disabled:opacity-50 ${set.completedAt ? "border-primary bg-primary text-primary-foreground" : "border-primary/40 bg-background text-primary"}`}>{set.saving ? "…" : <Check className="size-5"/>}</button>
          </div>
          {timed && !set.completedAt && <ExerciseCountdown setId={set.id} seconds={set.targetDurationSeconds ?? 30} onRecorded={(value) => change(set.id, "repsInput", String(value))}/>}
          {notesOpen[set.id] && <div><label className="mt-1.5 block text-xs font-medium text-muted-foreground">Set {set.setNumber} notes<input aria-label={`Set ${set.setNumber} notes input`} value={set.notesInput} onChange={(event) => change(set.id, "notesInput", event.target.value)} maxLength={500} placeholder="Add a brief set note" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground outline-none focus:border-primary"/></label>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-xs">
            <input type="checkbox" checked={set.observation?.kind === "WARMUP"} onChange={(event) => {
              const kind = event.target.checked ? "WARMUP" : "WORKING";
              setSets((current) => current.map((row) => row.id === set.id ? {
                ...row, observation: { ...(row.observation ?? { rir: null, discomfort: null }), kind }, dirty: true,
              } : row));
            }} />Warm-up set
          </label>
          <label className="mt-2 grid gap-1 text-xs">Discomfort (optional)<select className="min-h-11 rounded-lg border px-2"
            value={set.observation?.discomfort ?? ""} onChange={event=>setSets(current=>current.map(row=>row.id===set.id?{
              ...row, observation:{...(row.observation ?? {kind:"WORKING",rir:null}),discomfort:(event.target.value||null) as SetObservation["discomfort"]},dirty:true
            }:row))}><option value="">Not reported</option><option value="NONE">None</option><option value="MUSCULAR">Muscular</option><option value="JOINT">Joint</option><option value="OTHER">Other</option></select></label></div>}
        </div>;
      })}</div>
    </div>
    <button type="button" disabled={adding} onClick={() => void addSet()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border bg-card text-sm font-semibold"><Plus className="size-4"/>{adding ? "Adding…" : "Add set"}</button>{error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    {ratingSet && <EffortDialog saving={ratingSet.saving} previous={ratingSet.effort} onChoose={effort=>void save(ratingSet.id,effort)}
      onClose={()=>{if (!ratingSet.completedAt || ratingSet.dirty) void save(ratingSet.id,ratingSet.effort ?? null); else setRatingSetId(null);}}/>}
    {exerciseId && <details className="mt-3 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Exercise notes and progression hold</summary>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={preference.hold} onChange={e=>void savePreference({...preference,hold:e.target.checked})}/>Hold weight progression
      </label>
      <label className="grid gap-1">Personal exercise notes<textarea className="rounded-xl border p-2" maxLength={500}
        value={preference.notes} onChange={e=>setPreference({...preference,notes:e.target.value})}/></label>
      <button type="button" className="min-h-11 px-3 font-semibold text-primary" onClick={()=>void savePreference(preference)}>Save exercise notes</button>
      <p role="status">{guidanceStatus}</p>
    </details>}
    {showNavigation && <nav className="mt-6 grid grid-cols-2 gap-3" aria-label="Exercise navigation">{previousId ? <Link onClick={(event) => offlineNavigation(event, `/offline/workout/${sessionId}/${previousId}`)} href={`/workouts/${sessionId}/exercises/${previousId}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border bg-card font-semibold"><ChevronLeft/>Previous</Link> : <span className="inline-flex min-h-12 items-center justify-center rounded-2xl border bg-muted text-muted-foreground">First exercise</span>}{nextId ? <Link onClick={(event) => offlineNavigation(event, `/offline/workout/${sessionId}/${nextId}`)} href={`/workouts/${sessionId}/exercises/${nextId}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-foreground text-background font-semibold">Next<ChevronRight/></Link> : <Link onClick={(event) => offlineNavigation(event, `/offline/finish/${sessionId}`)} href={`/workouts/${sessionId}/finish`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary text-primary-foreground font-semibold">Review finish<ChevronRight/></Link>}</nav>}
  </>;
}

function EffortDialog({saving,previous,onChoose,onClose}:{saving:boolean;previous?:SetEffortValue|null;onChoose:(effort:SetEffortValue)=>void;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current;if(node?.showModal)node.showModal();else if(node)node.open=true;},[]);
  return <dialog ref={dialog} aria-label="Set effort" onCancel={event=>{event.preventDefault();onClose();}}
    className="m-auto w-[min(94vw,26rem)] rounded-3xl bg-card p-4 text-foreground backdrop:bg-black/40">
    <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Set effort</h2>
      <button type="button" aria-label="Close effort rating" className="grid size-11 place-items-center rounded-full bg-muted" disabled={saving} onClick={onClose}><X size={20}/></button></div>
    <div className="grid gap-2">{([
      ["EASY",Smile,"border-emerald-300 bg-emerald-50 text-emerald-900"],
      ["MODERATE",Minus,"border-amber-300 bg-amber-50 text-amber-950"],
      ["HARD",Flame,"border-red-300 bg-red-50 text-red-900"],
    ] as const).map(([effort,Icon,tone])=><button key={effort} type="button" disabled={saving} aria-pressed={previous===effort} onClick={()=>onChoose(effort)}
      className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left font-semibold motion-safe:transition-transform motion-safe:active:scale-[.98] ${tone}`}>
      <Icon className="size-6" aria-hidden="true"/>{effortLabel[effort]}</button>)}</div>
  </dialog>;
}
