"use client";
import { useEffect, useRef, useState } from "react";
import { Dumbbell } from "lucide-react";
import type { BuilderProfile } from "@/lib/programme-builder";
import { ExerciseMediaViewer } from "./exercise-media-viewer";
const control = "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm";
export function ProgrammeExercisePicker({
  catalogue,
  selectedIds,
  replacing,
  onChoose,
  onClose,
}: {
  catalogue: BuilderProfile[];
  selectedIds: string[];
  replacing?: string;
  onChoose: (e: BuilderProfile) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState(""),
    [muscle, setMuscle] = useState(""),
    [equipment, setEquipment] = useState(""),
    [measurement, setMeasurement] = useState(""),
    [page, setPage] = useState(1),
    [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const available = catalogue.filter(
    (e) => e.active && e.available && !!e.revisionId,
  );
  const rows = available.filter(
    (e) =>
      (!query ||
        [e.name, e.slug, ...e.aliases]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (!muscle || e.muscles.some((m) => m.slug === muscle)) &&
      (!equipment || e.equipment.includes(equipment)) &&
      (!measurement || e.measurementType === measurement),
  );
  const pages = Math.max(1, Math.ceil(rows.length / 20)),
    current = Math.min(page, pages);
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      aria-label="Choose catalogue exercise"
      className="m-auto max-h-[92dvh] w-[min(64rem,96vw)] overflow-auto rounded-2xl border bg-background p-4 text-foreground"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-background py-2">
        <h2 className="text-xl font-semibold">
          {replacing ? "Replace exercise" : "Add exercise"}
        </h2>
        <button className={control} onClick={onClose}>
          Close catalogue
        </button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Defaults and the current immutable exercise definition are copied into
        this draft.
      </p>
      <div className="my-4 grid gap-2 sm:grid-cols-2">
        <input
          autoFocus
          aria-label="Search catalogue"
          placeholder="Name or alternative name"
          className={control}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Catalogue muscle"
          className={control}
          value={muscle}
          onChange={(e) => {
            setMuscle(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All muscles</option>
          {[
            ...new Map(
              available.flatMap((e) =>
                e.muscles.map((m) => [m.slug, m.name] as const),
              ),
            ),
          ]
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
        </select>
        <select
          aria-label="Catalogue equipment"
          className={control}
          value={equipment}
          onChange={(e) => {
            setEquipment(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All equipment</option>
          {[...new Set(available.flatMap((e) => e.equipment))]
            .sort()
            .map((name) => (
              <option key={name}>{name}</option>
            ))}
        </select>
        <select
          aria-label="Catalogue measurement"
          className={control}
          value={measurement}
          onChange={(e) => {
            setMeasurement(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Repetitions and duration</option>
          <option value="REPETITIONS">Repetitions</option>
          <option value="DURATION">Duration</option>
        </select>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        {rows.length} available exercises
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {rows.slice((current - 1) * 20, current * 20).map((e) => (
          <article key={e.id} className="rounded-xl border p-3">
            <div className="flex items-start gap-3">
              <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-white">
                {e.imagePath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={e.imagePath}
                    alt=""
                    width={64}
                    height={64}
                    loading="lazy"
                    className="size-full object-contain"
                  />
                ) : (
                  <Dumbbell className="size-5 text-primary" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{e.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {e.muscles
                    .filter((m) => m.role === "PRIMARY")
                    .map((m) => m.name)
                    .join(", ")}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {e.equipment.join(" · ") || "No equipment"}
                </p>
                <p className="mt-1 text-xs">
                  {e.measurementType === "DURATION"
                    ? `${e.defaultDurationSeconds}s work`
                    : `${e.defaultTargetReps} reps`}{" "}
                  · {e.defaultRestSeconds}s rest ·{" "}
                  {e.loadTrackingType === "MACHINE_LEVEL"
                    ? "Machine levels"
                    : e.loadEntryMode === "PER_DUMBBELL"
                      ? "kg per dumbbell"
                      : e.loadTrackingType === "KILOGRAM"
                        ? "Total kg"
                        : "No external load"}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className={control + " font-semibold disabled:opacity-50"}
                disabled={selectedIds.includes(e.id) && e.id !== replacing}
                onClick={() => onChoose(e)}
              >
                {selectedIds.includes(e.id) && e.id !== replacing
                  ? "Already in this day"
                  : "Use exercise"}
              </button>
              <button
                className={control}
                onClick={() => setPreview(preview === e.id ? null : e.id)}
              >
                {preview === e.id ? "Close preview" : "Preview media"}
              </button>
            </div>
            {preview === e.id && (
              <div className="mt-3 overflow-hidden rounded-xl border">
                <ExerciseMediaViewer
                  image={
                    e.imagePath
                      ? { storagePath: e.imagePath, altText: e.name }
                      : null
                  }
                  videoPath={e.videoPath}
                  preferenceControl={false}
                />
              </div>
            )}
          </article>
        ))}
      </div>
      {!rows.length && (
        <p className="rounded-xl border border-dashed p-5 text-sm">
          No matching available exercises.
        </p>
      )}
      <nav
        className="mt-4 flex items-center justify-between gap-3"
        aria-label="Exercise search pages"
      >
        <button
          className={control}
          disabled={current === 1}
          onClick={() => setPage(current - 1)}
        >
          Previous results
        </button>
        <span className="text-sm">
          Page {current} of {pages}
        </span>
        <button
          className={control}
          disabled={current === pages}
          onClick={() => setPage(current + 1)}
        >
          Next results
        </button>
      </nav>
    </dialog>
  );
}
