"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, GripVertical, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  builderDocumentSchema,
  defaultBuilderSlot,
  profileForSlot,
  reorder,
  weekdays,
  type BuilderDocument,
  type BuilderSlot,
  type BuilderProfile,
} from "@/lib/programme-builder";
import { loadInputLabel, formatLoad } from "@/lib/load-tracking";
import { ProgrammeExercisePicker } from "./programme-exercise-picker";
import { ProgrammeAnalysis } from "./programme-analysis";
import { programmeCommand } from "./programme-manager";
import { ExerciseMediaViewer } from "./exercise-media-viewer";
const control =
  "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
export type BuilderInitial = {
  id: string;
  revision: number;
  document: BuilderDocument;
  traineeId: string | null;
  programId: string | null;
  published: boolean;
  archived: boolean;
};
type PublicationPreview = {
  token: string;
  revision: number;
  versionNumber: number;
  activate: boolean;
  summary: string;
  warnings: string[];
  changes: {
    addedDays: string[];
    removedDays: string[];
    renamedDays: string[];
  };
};
export function ProgrammeBuilder({
  initial,
  catalogue,
  profiles,
  trainees,
}: {
  initial: BuilderInitial;
  catalogue: BuilderProfile[];
  profiles: Record<string, BuilderProfile>;
  trainees: Array<{ id: string; email: string }>;
}) {
  const router = useRouter();
  const [doc, setDoc] = useState(initial.document),
    [traineeId, setTraineeId] = useState(initial.traineeId),
    [revision, setRevision] = useState(initial.revision),
    [selectedDay, setSelectedDay] = useState(
      initial.document.days[0]?.key ?? null,
    );
  const [savedStamp, setSavedStamp] = useState(
      JSON.stringify({
        document: initial.document,
        traineeId: initial.traineeId,
      }),
    ),
    [failedStamp, setFailedStamp] = useState("");
  const [saving, setSaving] = useState(false),
    [working, setWorking] = useState(false),
    [published, setPublished] = useState(initial.published),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [picker, setPicker] = useState<{ day: string; replace?: string } | null>(
      null,
    ),
    [media, setMedia] = useState<string | null>(null);
  const [activate, setActivate] = useState(false),
    [preview, setPreview] = useState<PublicationPreview | null>(null),
    [confirmed, setConfirmed] = useState(false);
  const savingRef = useRef(false);
  const locked = published || initial.archived;
  const stamp = JSON.stringify({ document: doc, traineeId }),
    dirty = stamp !== savedStamp;
  const save = useCallback(async () => {
    if (savingRef.current || locked) return false;
    const validated = builderDocumentSchema.safeParse(doc, { jitless: true });
    if (!validated.success) {
      setError(validated.error.issues.map((i) => i.message).join(". "));
      setFailedStamp(JSON.stringify({ document: doc, traineeId }));
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    const payload = { document: doc, traineeId };
    try {
      const saved = await programmeCommand({
        action: "save",
        id: initial.id,
        revision,
        ...payload,
      });
      setRevision(saved.revision);
      setSavedStamp(JSON.stringify(payload));
      setFailedStamp("");
      setPreview(null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save draft");
      setFailedStamp(JSON.stringify(payload));
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [doc, traineeId, revision, initial.id, locked]);
  useEffect(() => {
    if (!dirty || saving || locked || stamp === failedStamp) return;
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [dirty, saving, locked, stamp, failedStamp, save]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function update(next: BuilderDocument) {
    setDoc(next);
    setPreview(null);
    setConfirmed(false);
    setNotice("");
  }
  function changeDay(
    key: string,
    fn: (
      day: BuilderDocument["days"][number],
    ) => BuilderDocument["days"][number],
  ) {
    update({ ...doc, days: doc.days.map((d) => (d.key === key ? fn(d) : d)) });
  }
  function addDay() {
    const key = crypto.randomUUID();
    update({
      ...doc,
      days: [
        ...doc.days,
        {
          key,
          slug: `day-${key.slice(0, 8)}`,
          name: `Workout ${doc.days.length + 1}`,
          exercises: [],
        },
      ],
    });
    setSelectedDay(key);
  }
  function duplicateDay(key: string) {
    const old = doc.days.find((d) => d.key === key)!;
    const id = crypto.randomUUID();
    const clone = {
      ...old,
      key: id,
      slug: `${old.slug.slice(0, 75)}-copy-${id.slice(0, 8)}`,
      name: `${old.name.slice(0, 90)} (copy)`,
      exercises: old.exercises.map((e) => ({ ...e, key: crypto.randomUUID() })),
    };
    const i = doc.days.findIndex((d) => d.key === key);
    const days = [...doc.days];
    days.splice(i + 1, 0, clone);
    update({ ...doc, days });
    setSelectedDay(id);
  }
  function removeDay(key: string) {
    const day = doc.days.find((d) => d.key === key)!;
    if (
      !window.confirm(
        `Remove ${day.name} from this draft? Published versions and workouts are preserved.`,
      )
    )
      return;
    const days = doc.days.filter((d) => d.key !== key);
    update({
      ...doc,
      days,
      weeklySchedule:
        doc.weeklySchedule?.map((k) => (k === key ? null : k)) ?? null,
    });
    setSelectedDay(days[0]?.key ?? null);
  }
  function choose(exercise: BuilderProfile) {
    if (!picker) return;
    changeDay(picker.day, (d) => ({
      ...d,
      exercises: picker.replace
        ? d.exercises.map((e) =>
            e.key === picker.replace
              ? { ...defaultBuilderSlot(exercise), key: e.key }
              : e,
          )
        : [...d.exercises, defaultBuilderSlot(exercise)],
    }));
    setPicker(null);
  }
  async function review() {
    setWorking(true);
    setError("");
    try {
      const p = await programmeCommand({
        action: "preview",
        id: initial.id,
        revision,
        activate,
      });
      setPreview(p);
      setConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setWorking(false);
    }
  }
  async function publish() {
    if (!preview || !confirmed) return;
    setWorking(true);
    setError("");
    try {
      const result = await programmeCommand({
        action: "publish",
        id: initial.id,
        revision: preview.revision,
        token: preview.token,
        confirmation: "PUBLISH_PROGRAMME",
      });
      setPublished(true);
      setPreview(null);
      setNotice(
        `Published immutable version ${result.versionNumber ?? preview.versionNumber}${preview.activate ? " and activated it for the trainee" : ". Activate it from Programmes when ready"}.`,
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publication failed");
    } finally {
      setWorking(false);
    }
  }
  const day = doc.days.find((d) => d.key === selectedDay) ?? doc.days[0];
  const traineeName =
    trainees.find((t) => t.id === traineeId)?.email ?? "No trainee assigned";
  return (
    <div className="space-y-5">
      <Link
        href="/admin/programmes"
        onClick={(e) => {
          if (
            dirty &&
            !window.confirm("This draft has unsaved changes. Leave the editor?")
          )
            e.preventDefault();
        }}
        className="text-sm font-semibold text-primary"
      >
        ← All programmes
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-primary">
            Visual programme builder
          </p>
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
            {doc.name}
          </h1>
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {locked
              ? published
                ? "Published · read only"
                : "Archived · read only"
              : saving
                ? "Saving draft…"
                : dirty
                  ? "Unsaved changes"
                  : "All changes saved"}{" "}
            · Draft revision {revision}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={locked || saving || working || !dirty}
            onClick={() => void save()}
          >
            <Save className="size-4" />
            Save draft
          </button>
          <button
            className={button + " bg-primary text-primary-foreground"}
            disabled={locked || saving || working || dirty || !traineeId}
            onClick={() => void review()}
          >
            {working ? "Validating…" : "Preview publication"}
          </button>
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-card p-3 text-sm text-destructive"
        >
          {error}
          <p className="mt-2">
            Your visible draft has been kept. Correct the values and save again.
            For a version conflict, open a fresh draft before publishing.
          </p>
        </div>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border bg-accent p-4 text-sm text-primary"
        >
          {notice}{" "}
          <Link className="underline" href="/admin/programmes">
            Back to programmes
          </Link>
        </p>
      )}
      <fieldset
        disabled={locked || working}
        className="grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <label className="text-sm">
          Programme name
          <input
            className={control + " mt-1"}
            value={doc.name}
            maxLength={120}
            onChange={(e) => update({ ...doc, name: e.target.value })}
          />
        </label>
        <label className="text-sm">
          Programme slug
          <input
            className={control + " mt-1"}
            disabled={!!initial.programId}
            value={doc.slug}
            onChange={(e) => update({ ...doc, slug: e.target.value })}
          />
        </label>
        <label className="text-sm">
          Assign to trainee
          <select
            className={control + " mt-1"}
            disabled={!!initial.programId}
            value={traineeId ?? ""}
            onChange={(e) => {
              setTraineeId(e.target.value || null);
              setPreview(null);
            }}
          >
            <option value="">Unassigned / reusable draft</option>
            {trainees.map((t) => (
              <option key={t.id} value={t.id}>
                {t.email}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm">
          <input
            type="checkbox"
            checked={activate}
            onChange={(e) => {
              setActivate(e.target.checked);
              setPreview(null);
            }}
          />
          Activate for trainee when published
        </label>
        <label className="text-sm sm:col-span-2 xl:col-span-4">
          Programme coaching notes
          <textarea
            className={control + " mt-1"}
            value={doc.notes}
            rows={2}
            maxLength={5000}
            onChange={(e) => update({ ...doc, notes: e.target.value })}
          />
        </label>
      </fieldset>
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Training and recovery days</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              A weekly schedule guides the trainee; workout-day selection stays
              flexible.
            </p>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={locked || working}
              checked={!!doc.weeklySchedule}
              onChange={(e) =>
                update({
                  ...doc,
                  weeklySchedule: e.target.checked ? Array(7).fill(null) : null,
                })
              }
            />
            Use weekly schedule
          </label>
        </div>
        {doc.weeklySchedule && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {weekdays.map((name, i) => (
              <label key={name} className="text-xs font-medium">
                {name}
                <select
                  aria-label={`${name} training schedule`}
                  className={control + " mt-1"}
                  disabled={locked || working}
                  value={doc.weeklySchedule![i] ?? ""}
                  onChange={(e) =>
                    update({
                      ...doc,
                      weeklySchedule: doc.weeklySchedule!.map((k, j) =>
                        i === j ? e.target.value || null : k,
                      ),
                    })
                  }
                >
                  <option value="">Recovery</option>
                  {doc.days.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <section className="rounded-2xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Workout days</h2>
              <button
                className={button}
                disabled={locked || working || doc.days.length >= 20}
                onClick={addDay}
              >
                <Plus className="size-4" />
                Add day
              </button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Drag a handle or use the arrow buttons to change order. Changes
              apply only after publication.
            </p>
            <div className="mt-3 space-y-2">
              {doc.days.map((d, i) => (
                <div
                  key={d.key}
                  data-day-key={d.key}
                  className={`flex items-center gap-2 rounded-xl border p-2 ${day?.key === d.key ? "border-primary/40 bg-accent/40" : ""}`}
                >
                  <OrderHandle
                    kind="day"
                    name={d.name}
                    index={i}
                    keys={doc.days.map((d) => d.key)}
                    disabled={locked || working}
                    onMove={(from, to) =>
                      update({ ...doc, days: reorder(doc.days, from, to) })
                    }
                  />
                  <button
                    className="min-h-11 min-w-0 flex-1 truncate text-left text-sm font-semibold"
                    onClick={() => setSelectedDay(d.key)}
                  >
                    {i + 1}. {d.name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {d.exercises.length} exercises
                    </span>
                  </button>
                  <button
                    className={button}
                    aria-label={`Move ${d.name} up`}
                    disabled={locked || working || i === 0}
                    onClick={() =>
                      update({ ...doc, days: reorder(doc.days, i, i - 1) })
                    }
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    className={button}
                    aria-label={`Move ${d.name} down`}
                    disabled={locked || working || i === doc.days.length - 1}
                    onClick={() =>
                      update({ ...doc, days: reorder(doc.days, i, i + 1) })
                    }
                  >
                    <ArrowDown className="size-4" />
                  </button>
                </div>
              ))}
            </div>
            {!doc.days.length && (
              <p className="mt-4 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                Add a workout day, then choose exercises from the catalogue.
              </p>
            )}
          </section>
          {day && (
            <section
              className="space-y-4 rounded-2xl border bg-card p-4"
              aria-label="Workout editor"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <label className="w-full min-w-0 text-sm sm:w-auto sm:flex-1">
                  Workout day name
                  <input
                    className={control + " mt-1"}
                    value={day.name}
                    disabled={locked || working}
                    maxLength={100}
                    onChange={(e) =>
                      changeDay(day.key, (d) => ({
                        ...d,
                        name: e.target.value,
                      }))
                    }
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={button}
                    disabled={locked || working || doc.days.length >= 20}
                    onClick={() => duplicateDay(day.key)}
                  >
                    Duplicate day
                  </button>
                  <button
                    className={button + " text-destructive"}
                    disabled={locked || working}
                    onClick={() => removeDay(day.key)}
                  >
                    Remove day
                  </button>
                </div>
              </div>
              <div className="space-y-3">
                {day.exercises.map((slot, i) => {
                  const p = profileForSlot(slot, profiles, catalogue);
                  return (
                    <section
                      key={slot.key}
                      data-slot-key={slot.key}
                      aria-label={`${p?.name ?? "Exercise"} configuration`}
                      className="rounded-2xl border bg-background p-3 sm:p-4"
                    >
                      <div className="flex items-start gap-2">
                        <OrderHandle
                          kind="slot"
                          name={p?.name ?? "exercise"}
                          index={i}
                          keys={day.exercises.map((s) => s.key)}
                          disabled={locked || working}
                          onMove={(from, to) =>
                            changeDay(day.key, (d) => ({
                              ...d,
                              exercises: reorder(d.exercises, from, to),
                            }))
                          }
                        />
                        {p?.imagePath && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.imagePath}
                            alt=""
                            loading="lazy"
                            width={48}
                            height={48}
                            className="size-12 shrink-0 rounded-lg border bg-white object-contain"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold">
                            {i + 1}. {p?.name ?? "Missing exercise"}
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {p?.muscles
                              .filter((m) => m.role === "PRIMARY")
                              .map((m) => m.name)
                              .join(", ")}{" "}
                            · {p?.equipment.join(" · ") || "No equipment"}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {p?.repMode === "PER_SIDE"
                              ? "Targets per side"
                              : "Total repetitions / work"}
                            {p && !p.active
                              ? " · Archived identity retained"
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          className={button}
                          aria-label={`Move exercise ${i + 1} up`}
                          disabled={locked || working || i === 0}
                          onClick={() =>
                            changeDay(day.key, (d) => ({
                              ...d,
                              exercises: reorder(d.exercises, i, i - 1),
                            }))
                          }
                        >
                          <ArrowUp className="size-4" />
                        </button>
                        <button
                          className={button}
                          aria-label={`Move exercise ${i + 1} down`}
                          disabled={
                            locked || working || i === day.exercises.length - 1
                          }
                          onClick={() =>
                            changeDay(day.key, (d) => ({
                              ...d,
                              exercises: reorder(d.exercises, i, i + 1),
                            }))
                          }
                        >
                          <ArrowDown className="size-4" />
                        </button>
                        <button
                          className={button}
                          disabled={locked || working}
                          onClick={() =>
                            setPicker({ day: day.key, replace: slot.key })
                          }
                        >
                          Replace
                        </button>
                        <button
                          className={button}
                          disabled={locked || working}
                          onClick={() =>
                            changeDay(day.key, (d) => ({
                              ...d,
                              exercises: d.exercises.filter(
                                (e) => e.key !== slot.key,
                              ),
                            }))
                          }
                        >
                          Remove
                        </button>
                        <button
                          className={button}
                          onClick={() =>
                            setMedia(media === slot.key ? null : slot.key)
                          }
                        >
                          {media === slot.key ? "Close media" : "Preview media"}
                        </button>
                      </div>
                      {media === slot.key && p && (
                        <div className="mt-3 overflow-hidden rounded-xl border">
                          <ExerciseMediaViewer
                            image={
                              p.imagePath
                                ? { storagePath: p.imagePath, altText: p.name }
                                : null
                            }
                            videoPath={p.videoPath}
                            preferenceControl={false}
                          />
                        </div>
                      )}
                      <SlotConfiguration
                        slot={slot}
                        disabled={locked || working}
                        onChange={(next) =>
                          changeDay(day.key, (d) => ({
                            ...d,
                            exercises: d.exercises.map((e) =>
                              e.key === slot.key ? next : e,
                            ),
                          }))
                        }
                      />
                    </section>
                  );
                })}
              </div>
              <button
                className={button + " w-full border-dashed"}
                disabled={locked || working || day.exercises.length >= 50}
                onClick={() => setPicker({ day: day.key })}
              >
                <Plus className="size-4" />
                Add exercise from catalogue
              </button>
            </section>
          )}
        </div>
        <ProgrammeAnalysis
          document={doc}
          profiles={profiles}
          catalogue={catalogue}
        />
      </div>
      {picker && (
        <ProgrammeExercisePicker
          catalogue={catalogue}
          selectedIds={
            doc.days
              .find((d) => d.key === picker.day)
              ?.exercises.map((e) => e.exerciseId) ?? []
          }
          replacing={
            doc.days
              .find((d) => d.key === picker.day)
              ?.exercises.find((e) => e.key === picker.replace)?.exerciseId
          }
          onChoose={choose}
          onClose={() => setPicker(null)}
        />
      )}
      {preview && (
        <section
          aria-label="Publication preview"
          className="space-y-4 rounded-2xl border border-primary/30 bg-card p-5"
        >
          <h2 className="text-xl font-semibold">
            Review version {preview.versionNumber}
          </h2>
          <p className="text-sm font-semibold">Trainee: {traineeName}</p>
          <p className="text-sm">{preview.summary}</p>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <p>Added days: {preview.changes.addedDays.join(", ") || "None"}</p>
            <p>
              Removed days: {preview.changes.removedDays.join(", ") || "None"}
            </p>
            <p>
              Renamed days: {preview.changes.renamedDays.join(", ") || "None"}
            </p>
          </div>
          {preview.warnings.map((w) => (
            <p key={w} className="text-sm text-amber-800">
              {w}
            </p>
          ))}
          <div className="grid gap-3 md:grid-cols-2">
            {doc.days.map((d) => (
              <div key={d.key} className="rounded-xl border p-3">
                <h3 className="font-semibold">{d.name}</h3>
                <ol className="mt-2 space-y-2 text-sm">
                  {d.exercises.map((s) => (
                    <li key={s.key}>
                      <strong>
                        {profileForSlot(s, profiles, catalogue)?.name}
                      </strong>{" "}
                      · {s.sets} ×{" "}
                      {s.measurementType === "DURATION"
                        ? `${s.targetDurationSeconds}s`
                        : `${s.targetReps} reps`}{" "}
                      ·{" "}
                      {formatLoad(
                        s.loadTrackingType,
                        s.loadEntryMode,
                        s.loadValue,
                        {
                          legacyWeightKg: s.legacyWeightKg,
                          blank: "Load not set",
                        },
                      )}{" "}
                      · {s.restSeconds}s rest
                      {s.targetRpe !== null ? ` · RPE ${s.targetRpe}` : ""}
                      {s.progressionTarget && (
                        <p>Progression: {s.progressionTarget}</p>
                      )}
                      {s.coachingNotes && <p>Coaching: {s.coachingNotes}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I reviewed the prescription, trainee and activation choice.
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              disabled={working}
              onClick={() => setPreview(null)}
            >
              Cancel publication
            </button>
            <button
              className={button + " bg-primary text-primary-foreground"}
              disabled={working || !confirmed || dirty}
              onClick={() => void publish()}
            >
              {working ? "Publishing…" : "Publish programme version"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
function SlotConfiguration({
  slot,
  disabled,
  onChange,
}: {
  slot: BuilderSlot;
  disabled: boolean;
  onChange: (s: BuilderSlot) => void;
}) {
  const update = <K extends keyof BuilderSlot>(key: K, value: BuilderSlot[K]) =>
    onChange({ ...slot, [key]: value });
  const label =
    slot.loadTrackingType === null
      ? "Legacy weight (kg)"
      : loadInputLabel(slot.loadTrackingType, slot.loadEntryMode);
  return (
    <fieldset disabled={disabled} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-medium">
          Sets
          <input
            className={control + " mt-1"}
            type="number"
            min={1}
            max={20}
            value={slot.sets}
            onChange={(e) => update("sets", Number(e.target.value))}
          />
        </label>
        {slot.measurementType === "DURATION" ? (
          <label className="text-xs font-medium">
            Work duration (seconds)
            <input
              className={control + " mt-1"}
              type="number"
              min={1}
              max={86400}
              value={slot.targetDurationSeconds ?? ""}
              onChange={(e) =>
                update(
                  "targetDurationSeconds",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
          </label>
        ) : (
          <label className="text-xs font-medium">
            Target repetitions
            <input
              className={control + " mt-1"}
              type="number"
              min={1}
              max={999}
              value={slot.targetReps}
              onChange={(e) => update("targetReps", Number(e.target.value))}
            />
          </label>
        )}
        {label ? (
          <label className="text-xs font-medium">
            {label}
            <input
              className={control + " mt-1"}
              type="number"
              min={0}
              max={9999}
              step={slot.loadTrackingType === "MACHINE_LEVEL" ? 1 : 0.25}
              value={
                (slot.loadTrackingType === null
                  ? slot.legacyWeightKg
                  : slot.loadValue) ?? ""
              }
              placeholder="Use previous load"
              onChange={(e) =>
                update(
                  slot.loadTrackingType === null
                    ? "legacyWeightKg"
                    : "loadValue",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
          </label>
        ) : (
          <p className="self-center text-xs text-muted-foreground">
            {slot.loadTrackingType === "BODYWEIGHT"
              ? "Bodyweight"
              : "No external load"}
          </p>
        )}
        <label className="text-xs font-medium">
          Rest (seconds)
          <input
            className={control + " mt-1"}
            type="number"
            min={0}
            max={3600}
            value={slot.restSeconds}
            onChange={(e) => update("restSeconds", Number(e.target.value))}
          />
        </label>
        <label className="text-xs font-medium">
          Target effort (RPE)
          <input
            className={control + " mt-1"}
            type="number"
            min={1}
            max={10}
            step={0.5}
            value={slot.targetRpe ?? ""}
            placeholder="Optional"
            onChange={(e) =>
              update(
                "targetRpe",
                e.target.value === "" ? null : Number(e.target.value),
              )
            }
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={slot.autoRest}
            onChange={(e) => update("autoRest", e.target.checked)}
          />
          Automatic rest timer
        </label>
      </div>
      <details>
        <summary className="min-h-9 cursor-pointer py-2 text-sm font-semibold">
          Progression and coaching notes
          {slot.progressionTarget || slot.coachingNotes ? " · configured" : ""}
        </summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Progression target
            <textarea
              className={control + " mt-1"}
              value={slot.progressionTarget}
              maxLength={1000}
              placeholder="e.g. Add 1 kg after all sets reach 12 reps at RPE 8"
              onChange={(e) => update("progressionTarget", e.target.value)}
            />
          </label>
          <label className="text-xs font-medium">
            Exercise coaching notes
            <textarea
              className={control + " mt-1"}
              value={slot.coachingNotes}
              maxLength={2000}
              onChange={(e) => update("coachingNotes", e.target.value)}
            />
          </label>
        </div>
      </details>
    </fieldset>
  );
}
function OrderHandle({
  kind,
  name,
  index,
  keys,
  disabled,
  onMove,
}: {
  kind: "day" | "slot";
  name: string;
  index: number;
  keys: string[];
  disabled: boolean;
  onMove: (from: number, to: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Drag ${name} to reorder; arrow keys move`}
      title="Drag to reorder, or use arrow keys"
      disabled={disabled}
      style={{ touchAction: "none" }}
      className={`grid min-h-11 min-w-9 shrink-0 cursor-grab place-items-center rounded-lg border active:cursor-grabbing ${dragging ? "bg-primary text-primary-foreground" : "bg-background"}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          onMove(index, index + (e.key === "ArrowUp" ? -1 : 1));
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDragging(true);
      }}
      onPointerCancel={() => setDragging(false)}
      onPointerUp={(e) => {
        if (!dragging) return;
        const target = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest(`[data-${kind}-key]`);
        const key = target?.getAttribute(`data-${kind}-key`);
        if (key) onMove(index, keys.indexOf(key));
        setDragging(false);
      }}
    >
      <GripVertical className="size-4" />
    </button>
  );
}
