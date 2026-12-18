"use client";

import type { Progression } from "@/lib/progression";

import { ChartNoAxesCombined, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  formatLoad,
  type LoadEntryModeValue,
  type LoadTrackingTypeValue,
} from "@/lib/load-tracking";
import { effortLabel } from "@/lib/set-effort";
import {
  trainingTrend,
  type TrainingInsights,
} from "@/lib/training-performance";

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/London",
});
const formatDate = (value: string) => date.format(new Date(value));
const control =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold";

function TrendChart({
  label,
  points,
  weeks,
  end,
  format,
}: {
  label: string;
  points: { date: string; value: number }[];
  weeks: number;
  end: string;
  format: (value: number) => string;
}) {
  if (points.length < 2)
    return (
      <p className="text-sm text-muted-foreground">
        {label} needs two recorded sessions in this period.
      </p>
    );
  const maximum = Math.max(...points.map((p) => p.value));
  const minimum = Math.min(...points.map((p) => p.value));
  const windowMs = weeks * 7 * 86400000;
  const coordinates = points.map((p) => [
    6 + 288 * (1 - (Date.parse(end) - Date.parse(p.date)) / windowMs),
    55 - (49 * (p.value - minimum)) / (maximum - minimum || 1),
  ]);
  return (
    <figure className="rounded-xl border bg-background p-3" aria-label={label}>
      <figcaption className="flex flex-wrap justify-between gap-1 text-sm">
        <strong>{label}</strong>
        <span>
          {format(points[0].value)} → {format(points.at(-1)!.value)}
        </span>
      </figcaption>
      <svg
        viewBox="0 0 300 62"
        className="mt-2 h-16 w-full text-primary"
        aria-hidden="true"
      >
        <polyline
          points={coordinates.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        {coordinates.map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r="2.5" fill="currentColor" />
        ))}
      </svg>
      <details className="text-xs">
        <summary className="min-h-8 cursor-pointer py-2">
          View recorded values
        </summary>
        <ul>
          {points.map((p, i) => (
            <li key={i}>
              {formatDate(p.date)} · {format(p.value)}
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}

export type ProgressionSlot = {
  versionId: string;
  daySlug: string;
  exerciseId: string;
  restSeconds: number;
};

export function ExerciseInsights({
  data,
  progression,
  programmeSlot,
  onAccept,
  eligibleSets = [],
  name,
  type,
  mode,
  timed,
  perSide,
  currentLoad,
  entered,
}: {
  data?: TrainingInsights;
  progression?: Progression;
  programmeSlot?: ProgressionSlot;
  onAccept?: (set: Progression["sets"][number]) => void;
  eligibleSets?: number[];
  name?: string;
  type: LoadTrackingTypeValue | null;
  mode: LoadEntryModeValue | null;
  timed: boolean;
  perSide: boolean;
  currentLoad: number | null;
  entered: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [published, setPublished] = useState(false);
  async function publish() {
    if (!programmeSlot || !progression) return;
    setSaving(true);
    setMessage("");
    try {
      const { restSeconds, ...slot } = programmeSlot;
      const response = await fetch("/api/programmes/customise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "progression",
          ...slot,
          confirmation: "CHANGE_FUTURE_WORKOUTS",
          restSeconds: progression.rest ?? restSeconds,
          prescription: {
            pattern: progression.pattern,
            sets: progression.sets
              .filter((set) => set.applicable)
              .map(({ number, load, work }) => ({ number, load, work })),
          },
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setPublished(true);
      setConfirming(false);
      setMessage(
        `Version ${body.versionNumber} will be used for future workouts.`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save the progression plan.",
      );
    } finally {
      setSaving(false);
    }
  }
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [weeks, setWeeks] = useState<4 | 8 | 12>(8);
  const work = (n: number) =>
    timed ? `${n}s` : `${n} reps${perSide ? " per side" : ""}`;
  const load = (n: number | null) =>
    formatLoad(type, mode, n, { blank: "—", legacyWeightKg: n });
  const trend = data ? trainingTrend(data, weeks) : [];
  const hasResistance = type === "KILOGRAM" || type === "MACHINE_LEVEL";
  const comparison =
    data?.comparison === "More work at the same resistance"
      ? timed
        ? "Longer duration at the same resistance"
        : "More repetitions at the same resistance"
      : data?.comparison;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={control}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <ChartNoAxesCombined size={16} aria-hidden="true" /> Insights
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClose={() => trigger.current?.focus({ preventScroll: true })}
        className="inset-x-0 bottom-0 top-auto m-0 max-h-[88dvh] w-full max-w-none overflow-auto overscroll-contain rounded-t-3xl border bg-card text-foreground backdrop:bg-black/50 sm:inset-0 sm:m-auto sm:w-[min(36rem,94vw)] sm:rounded-3xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-card p-4">
          <div>
            <h3 id={heading} className="text-lg font-semibold">
              Exercise insights
            </h3>
            {name && <p className="text-sm text-muted-foreground">{name}</p>}
          </div>
          <button
            type="button"
            aria-label="Close insights"
            className={control}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </header>
        <div className="space-y-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-accent p-3">
              <dt>
                {entered
                  ? "Highest entered resistance"
                  : "Highest resistance this workout"}
              </dt>
              <dd className="font-semibold">{load(currentLoad)}</dd>
            </div>
            <div className="rounded-xl bg-muted p-3">
              <dt>Previous working resistance</dt>
              <dd className="font-semibold">
                {data?.latest ? load(data.latest.load) : "—"}
              </dd>
            </div>
          </dl>
          {!data?.last ? (
            <p className="text-sm text-muted-foreground">
              No comparable sets are available in this workout snapshot.
              Insights use synchronised, completed sets with the same exercise
              revision and resistance convention.
            </p>
          ) : (
            <>
              <p className="text-sm">
                <strong>{comparison}</strong> · Recorded sets from the latest
                two comparable workouts
              </p>
              <section className="rounded-xl border p-3 text-sm">
                <h4 className="font-semibold">Last recorded performance</h4>
                <p className="text-muted-foreground">
                  {formatDate(data.last.date)}
                </p>
                <ul className="mt-2 space-y-1">
                  {data.last.sets.map((s, i) => (
                    <li key={i}>
                      Set {s.number} · {load(s.load)} · {work(s.work)}
                      {s.effort && ` · ${effortLabel[s.effort]}`}
                    </li>
                  ))}
                </ul>
                {data.workingRun && (
                  <p className="mt-2">
                    {data.workingRun.sessions} consecutive comparable{" "}
                    {data.workingRun.sessions === 1 ? "workout" : "workouts"} at{" "}
                    {load(data.latest!.load)} since{" "}
                    {formatDate(data.workingRun.since)}
                  </p>
                )}
              </section>
              {progression && (
                <section className="grid gap-3 rounded-xl border p-3 text-sm">
                  <h4 className="font-semibold">Next-set guidance</h4>
                  {progression.recoveryReason && (
                    <p>{progression.recoveryReason}</p>
                  )}
                  {progression.plateau && (
                    <p>
                      Recent comparable working sets have stayed at the same
                      resistance and repetitions.
                    </p>
                  )}
                  {progression.estimate !== null && (
                    <p>
                      Estimated one-rep maximum · {load(progression.estimate)}
                    </p>
                  )}
                  {progression.rest !== null && (
                    <p>
                      Consider {progression.rest}s of rest. Reps fell on a later
                      set at the same resistance and no reserve was reported.
                    </p>
                  )}
                  {!progression.sets.length && (
                    <p>
                      No comparable working sets at this exercise position yet.
                    </p>
                  )}
                  {progression.sets
                    .filter((set) => !dismissed.includes(set.number))
                    .map((set) => (
                      <div
                        key={set.number}
                        className="grid gap-2 border-t pt-2"
                      >
                        <strong>
                          Set {set.number} · {set.decision}
                        </strong>
                        <p>
                          {set.applicable &&
                            `${load(set.load)} · ${work(set.work)}. `}
                          {set.reason}
                        </p>
                        {set.applicable &&
                          eligibleSets.includes(set.number) &&
                          onAccept && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                className={control}
                                onClick={() => {
                                  onAccept(set);
                                  setDismissed((ids) => [...ids, set.number]);
                                  dialog.current?.close();
                                }}
                              >
                                Use in set {set.number}
                              </button>
                              <button
                                type="button"
                                className={control}
                                onClick={() =>
                                  setDismissed((ids) => [...ids, set.number])
                                }
                              >
                                Decline
                              </button>
                            </div>
                          )}
                      </div>
                    ))}
                  {programmeSlot &&
                    !published &&
                    !dismissed.length &&
                    progression.sets.some((set) => set.applicable) &&
                    (confirming ? (
                      <div className="grid gap-2 border-t pt-2">
                        <p>
                          Publish the shown set targets and{" "}
                          {progression.rest ?? programmeSlot.restSeconds}s rest
                          for this training day. Your current workout remains on
                          its original version.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={control}
                            disabled={saving}
                            onClick={publish}
                          >
                            {saving
                              ? "Saving…"
                              : "Confirm future workout changes"}
                          </button>
                          <button
                            type="button"
                            className={control}
                            disabled={saving}
                            onClick={() => setConfirming(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={control}
                        onClick={() => setConfirming(true)}
                      >
                        Use these targets in future workouts
                      </button>
                    ))}
                  {message && <p role="status">{message}</p>}
                </section>
              )}
              <section className="grid gap-1 text-sm">
                <h4 className="font-semibold">Recorded personal bests</h4>
                {hasResistance && data.record && (
                  <p>
                    Highest resistance · {load(data.record.load)} ×{" "}
                    {work(data.record.work)}
                  </p>
                )}
                {data.workRecord != null && (
                  <p>
                    Most {timed ? "time" : "repetitions"} in a set ·{" "}
                    {work(data.workRecord)}
                  </p>
                )}
              </section>
              <section className="text-sm">
                <h4 className="font-semibold">Recent effort</h4>
                {data.recentEffort.length ? (
                  <ul>
                    {data.recentEffort.map((s, i) => (
                      <li key={i}>
                        {formatDate(s.date)} · Set {s.number} ·{" "}
                        {effortLabel[s.effort!]}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No ratings recorded.</p>
                )}
              </section>
              <section className="grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold">Performance trends</h4>
                  <div
                    role="group"
                    aria-label="Trend period"
                    className="flex gap-1"
                  >
                    {([4, 8, 12] as const).map((period) => (
                      <button
                        type="button"
                        key={period}
                        className={`${control} ${weeks === period ? "bg-accent text-primary" : ""}`}
                        aria-pressed={weeks === period}
                        onClick={() => setWeeks(period)}
                      >
                        {period} weeks
                      </button>
                    ))}
                  </div>
                </div>
                {hasResistance && (
                  <TrendChart
                    label="Highest set resistance"
                    end={data.asOf}
                    weeks={weeks}
                    format={load}
                    points={trend.flatMap((p) =>
                      p.load === null ? [] : [{ date: p.date, value: p.load }],
                    )}
                  />
                )}
                <TrendChart
                  label={
                    timed
                      ? "Duration at the top set"
                      : "Repetitions at the top set"
                  }
                  end={data.asOf}
                  weeks={weeks}
                  format={work}
                  points={trend.map((p) => ({ date: p.date, value: p.work }))}
                />
              </section>
              <p className="text-xs text-muted-foreground">
                Updated{" "}
                <time dateTime={data.asOf}>
                  {formatDate(data.asOf)} ·{" "}
                  {new Intl.DateTimeFormat("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Europe/London",
                    timeZoneName: "short",
                  }).format(new Date(data.asOf))}
                </time>
                . Charts and records summarise logged sets. Effort is
                self-reported.
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
