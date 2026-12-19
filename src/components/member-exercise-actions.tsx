"use client";

import { Ellipsis, ArrowLeftRight, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getOfflineOutbox, getOfflineWorkout, updateOfflineWorkout } from "@/lib/offline-db";
import type { OfflineExercise } from "@/lib/offline-types";
import { matchesCatalogueSearch } from "@/lib/catalogue-search";
import { loadInputLabel, formatLoad } from "@/lib/load-tracking";
import type { MemberOptions } from "@/server/member-programme";
import { ExerciseCatalogueFilters,ExerciseCatalogueSummary } from "./exercise-catalogue-option";
import { ExerciseThumbnail } from "./exercise-thumbnail";

const control = "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm";
const primary =
  "min-h-12 rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50";
type Slot = {
  versionId: string;
  daySlug: string;
  exerciseId: string;
  name: string;
  inWorkout?: boolean;
  workoutId?:string;
  currentExerciseSessionId?:string;
  currentDirty?:boolean;
};
type Alternative = MemberOptions["alternatives"][number];

async function requestChange(body: object) {
  if (!navigator.onLine)
    throw new Error(
      "Reconnect to change your programme. You can keep logging sets offline.",
    );
  const response = await fetch("/api/programmes/customise", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function MemberExerciseActions(props: Slot) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Exercise actions for ${props.name}`}
        aria-haspopup="dialog"
        className="grid size-11 shrink-0 place-items-center rounded-xl text-primary hover:bg-accent"
        onClick={() => setOpen(true)}
      >
        <Ellipsis />
      </button>
      {open && <ExerciseDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function ExerciseDialog({
  versionId,
  daySlug,
  exerciseId,
  name,
  inWorkout, workoutId, currentExerciseSessionId, currentDirty,
  close,
}: Slot & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [options, setOptions] = useState<MemberOptions>();
  const [replace, setReplace] = useState(false);
  const [replaceCurrent,setReplaceCurrent] = useState(false);
  const [allDays, setAllDays] = useState(false);
  const [muscle,setMuscle] = useState(""), [gear,setGear] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(12);
  const [choice, setChoice] = useState<Alternative>();
  const [reason, setReason] = useState("");
  const [exclude, setExclude] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<number>();
  const [values, setValues] = useState({
    sets: "",
    target: "",
    load: "",
    rest: "",
  });
  const slot = { versionId: options?.activeVersionId ?? versionId, daySlug, exerciseId, workoutId };
  const affected =
    options?.days.filter((day) => allDays || day.slug === daySlug) ?? [];
  const timed = choice?.measurementType === "DURATION";
  const loadLabel =
    choice && loadInputLabel(choice.loadTrackingType, choice.loadEntryMode);
  const load = values.load === "" ? null : Number(values.load);
  const results =
    options?.alternatives.filter(
      (e) =>
        (!allDays || !e.duplicate) && (!muscle || e.muscles.some(m=>m.name===muscle)) && (!gear || e.equipment.includes(gear)) &&
        matchesCatalogueSearch(query, [
          e.name,
          e.slug,
          e.movement,
          ...e.aliases,
          ...e.equipment,
          ...e.muscles.map((m) => m.name),
        ]),
    ) ?? [];
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo?.(0, 0);
  }, [choice, preview, saved]);

  async function start(replacing: boolean) {
    setBusy(true);
    setError("");
    setReplace(replacing);
    try {
      setOptions(await requestChange({ action: "options", ...slot }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function choose(e: Alternative) {
    setChoice(e);
    setValues({
      sets: "3",
      target: String(
        e.measurementType === "DURATION"
          ? (e.defaultDurationSeconds ?? 30)
          : e.defaultTargetReps,
      ),
      load: "",
      rest: String(e.defaultRestSeconds),
    });
  }
  async function apply() {
    setBusy(true);
    setError("");
    try {
      if (replaceCurrent && workoutId && currentExerciseSessionId) {
        const [local, pending] = await Promise.all([getOfflineWorkout(workoutId),getOfflineOutbox()]);
        const item=local?.exercises.find(e=>e.id===currentExerciseSessionId);
        if (!item || currentDirty || item.sets.some(s=>s.completedAt) || pending.some(m=>m.sessionId===workoutId &&
            (m.targetId===item.id || m.payload.exerciseSessionId===item.id || item.sets.some(s=>s.id===m.targetId) ||
             m.type==="COMPLETE_WORKOUT" || m.type==="FINISH_WORKOUT")))
          throw new Error("This exercise has local edits or recorded sets. Save the change for future workouts only.");
      }
      const result = await requestChange({
        action: "apply",
        currentExerciseSessionId:replaceCurrent?currentExerciseSessionId:undefined,
        ...slot,
        allDays,
        reason,
        exclude,
        confirmation: "CHANGE_FUTURE_WORKOUTS",
        replacement: choice
          ? {
              exerciseId: choice.id,
              revisionId: choice.revisionId,
              sets: Number(values.sets),
              target: Number(values.target),
              restSeconds: Number(values.rest),
              loadValue: load,
            }
          : null,
      });
      setSaved(result.versionNumber);
      if(result.currentExercise && workoutId) {
        const replacement = result.currentExercise as OfflineExercise;
        await updateOfflineWorkout(workoutId,w=>({
          ...w,
          currentExerciseId: w.currentExerciseId === currentExerciseSessionId ? replacement.id : w.currentExerciseId,
          exercises:w.exercises.map(e=>e.id===currentExerciseSessionId?replacement:e),
        }));
        window.dispatchEvent(new CustomEvent("vicgym:exercise-replaced", {
          detail: { originalId: currentExerciseSessionId, replacement },
        }));
      }
      if(inWorkout) router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function dismiss() {
    if (busy) return;
    close();
    if (saved && !inWorkout) router.refresh();
  }
  return (
    <dialog
      ref={dialog}
      aria-label={`Customise ${name}`}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] overflow-auto rounded-3xl border bg-card p-5 text-foreground backdrop:bg-black/50"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-primary">Future workouts</p>
          <h2 className="text-lg font-semibold">{name}</h2>
        </div>
        <button className={control} disabled={busy} onClick={dismiss}>
          {saved ? "Done" : "Close"}
        </button>
      </div>
      {saved ? (
        <p role="status">
          Programme version {saved} is active. {replaceCurrent ? "Today’s exercise has also been replaced." : "Today’s workout is unchanged."}
        </p>
      ) : !options ? (
        <div className="grid gap-3">
          <button
            disabled={busy}
            className={primary + " flex items-center justify-center gap-2"}
            onClick={() => start(true)}
          >
            <ArrowLeftRight size={18} />
            Replace exercise
          </button>
          <button
            disabled={busy}
            className={
              control +
              " flex items-center justify-center gap-2 text-destructive"
            }
            onClick={() => start(false)}
          >
            <Trash2 size={18} />
            Remove exercise
          </button>
          {busy && <p role="status">Loading your programme…</p>}
        </div>
      ) : preview ? (
        <section className="grid gap-4">
          <h3 className="font-semibold">
            {choice ? `Replace with ${choice.name}` : `Remove ${name}`}
          </h3>
          <p>{affected.map((d) => d.name).join(" · ")}</p>
          {choice && (
            <p className="rounded-xl bg-accent p-3">
              {values.sets} × {values.target}{" "}
              {timed
                ? "seconds"
                : choice.repMode === "PER_SIDE"
                  ? "reps per side"
                  : "reps"}{" "}
              · {values.rest}s rest
              {loadLabel &&
                " · " +
                  formatLoad(
                    choice.loadTrackingType,
                    choice.loadEntryMode,
                    load,
                    { blank: "Use previous load if available" },
                  )}
            </p>
          )}
          {exclude && <p>Exclude {name} from future coaching suggestions.</p>}
          {reason && <p className="break-words">Reason: {reason}</p>}
          <p className="text-sm text-muted-foreground">
            This creates a new programme version. {replaceCurrent ? "This untouched exercise will also change today." : "Today’s exercises stay as recorded."}
          </p>
          <button className={primary+" sticky bottom-0"} disabled={busy} onClick={apply}>
            {busy ? "Saving…" : "Confirm programme change"}
          </button>
          <button
            className={control}
            disabled={busy}
            onClick={() => {
              setPreview(false);
              setError("");
            }}
          >
            Back to edit
          </button>
        </section>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!replace || choice) setPreview(true);
          }}
        >
          {options.days.length > 1 && (
            <label className="grid gap-1 text-sm">
              Apply to
              <select
                className={control}
                value={allDays ? "all" : "one"}
                onChange={(e) => {
                  setAllDays(e.target.value === "all");
                  setChoice(undefined);
                }}
              >
                <option value="one">
                  {options.days.find((d) => d.slug === daySlug)?.name} only
                </option>
                <option value="all">
                  All {options.days.length} training days with this exercise
                </option>
              </select>
            </label>
          )}
          {replace && !choice ? (
            <>
              {options.limitations && (
                <p className="rounded-xl bg-muted p-3 text-sm">
                  Consider your restrictions: {options.limitations}
                </p>
              )}
              <input
                className={control}
                type="search"
                aria-label="Search alternatives"
                placeholder="Exercise, muscle or equipment"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(12);
                }}
              />
              <ExerciseCatalogueFilters muscle={muscle} gear={gear} muscles={[...new Set(options.alternatives.flatMap(e=>e.muscles.map(m=>m.name)))].sort()}
                equipment={[...new Set(options.alternatives.flatMap(e=>e.equipment))].sort()} onMuscle={e=>{setMuscle(e);setLimit(12);}} onEquipment={e=>{setGear(e);setLimit(12);}}/>
              <div className="divide-y">
                {results.slice(0, limit).map((e) => (
                  <button
                    type="button"
                    key={e.id}
                    onClick={() => choose(e)}
                    className="flex w-full items-center gap-3 py-3 text-left"
                  >
                    <ExerciseCatalogueSummary image={e.imagePath} name={e.name} muscles={e.muscles} equipment={e.equipment} load={loadInputLabel(e.loadTrackingType,e.loadEntryMode)}/>
                    <span className="grid max-w-24 gap-1 text-xs">
                      {e.movement && (
                        <span className="text-primary">
                          {e.similar && "Similar movement · "}
                          {e.movement.replaceAll("-", " ")}
                        </span>
                      )}
                      {e.caution && (
                        <span className="font-semibold text-foreground">
                          Uses an area in your limitations
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
              {!results.length && (
                <p>No available matches. Try another search or training day.</p>
              )}
              {results.length > limit && (
                <button
                  type="button"
                  className={control}
                  onClick={() => setLimit(limit + 12)}
                >
                  Show more
                </button>
              )}
            </>
          ) : (
            <>
              {choice && (
                <>
                  <button
                    type="button"
                    className="flex items-center gap-3 text-left font-semibold text-primary"
                    onClick={() => setChoice(undefined)}
                  >
                    <ExerciseThumbnail
                      name={choice.name}
                      path={choice.imagePath}
                    />
                    {choice.name} · Change
                  </button>
                  <div className="rounded-xl bg-muted p-3 text-sm">
                    <strong>Previous performance</strong>
                    {choice.previousPerformance.length ? (
                      choice.previousPerformance.map((line) => (
                        <p key={line}>{line}</p>
                      ))
                    ) : (
                      <p>No compatible completed sets yet.</p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(["sets", "target", "rest", "load"] as const).map(
                      (field) => {
                        const label = {
                          sets: "Sets",
                          target: timed
                            ? "Seconds"
                            : choice.repMode === "PER_SIDE"
                              ? "Reps per side"
                              : "Reps",
                          rest: "Rest (seconds)",
                          load: loadLabel,
                        }[field];
                        return (
                          label && (
                            <label
                              key={field}
                              className="grid content-end gap-1 text-sm"
                            >
                              {label}
                              <input
                                className={control + " min-w-0 w-full"}
                                type="number"
                                min={
                                  field === "load" || field === "rest" ? 0 : 1
                                }
                                max={
                                  {
                                    sets: 20,
                                    target: timed ? 86400 : 999,
                                    rest: 3600,
                                    load: 9999,
                                  }[field]
                                }
                                required={field !== "load"}
                                step={
                                  field === "load" &&
                                  choice.loadTrackingType === "KILOGRAM"
                                    ? 0.01
                                    : 1
                                }
                                value={values[field]}
                                onChange={(e) =>
                                  setValues({
                                    ...values,
                                    [field]: e.target.value,
                                  })
                                }
                              />
                            </label>
                          )
                        );
                      },
                    )}
                  </div>
                  {loadLabel && (
                    <p className="text-xs text-muted-foreground">
                      Leave resistance blank to use this exercise’s previous
                      load when available.
                    </p>
                  )}
                </>
              )}
              <label className="grid gap-1 text-sm">
                Reason for your coach (optional)
                <input
                  className={control}
                  maxLength={300}
                  value={reason}
                  placeholder="Discomfort, preference, equipment…"
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={exclude}
                  onChange={(e) => setExclude(e.target.checked)}
                />
                Exclude {name} from future coaching suggestions on all days
              </label>
              {choice && currentExerciseSessionId && !currentDirty && <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={replaceCurrent} onChange={e=>setReplaceCurrent(e.target.checked)}/>Also replace this exercise in today’s workout
              </label>}
              {!choice && affected.some((d) => d.onlyExercise) ? (
                <p role="alert">
                  Each day needs an exercise. Choose a replacement instead.
                </p>
              ) : (
                <button className={primary+" sticky bottom-0"}>
                  Preview {replace ? "replacement" : "removal"}
                </button>
              )}
            </>
          )}
        </form>
      )}
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}

export function MemberExclusions({
  items,
}: {
  items: { exerciseId: string; name: string; changedAt: string }[];
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function allow(exerciseId: string, changedAt: string) {
    try {
      await requestChange({ action: "allow", exerciseId, changedAt });
      setMessage(
        "Allowed in future suggestions. Your current plan stays the same.",
      );
      router.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <details className="mt-5 rounded-2xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold">
        My exercise exclusions ({items.length})
      </summary>
      {items.map((item) => (
        <div
          key={item.exerciseId}
          className="mt-3 flex items-center justify-between gap-3 text-sm"
        >
          {item.name}
          <button
            className={control}
            onClick={() => allow(item.exerciseId, item.changedAt)}
          >
            Allow again
          </button>
        </div>
      ))}
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {message ||
          "These exercises are excluded from future suggestions until you allow them again."}
      </p>
    </details>
  );
}
