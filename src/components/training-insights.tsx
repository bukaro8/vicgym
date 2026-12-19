"use client";

import { ChartNoAxesCombined, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  formatLoad,
  type LoadEntryModeValue,
  type LoadTrackingTypeValue,
} from "@/lib/load-tracking";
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
    <figure
      className="training-trend rounded-xl border bg-background p-3"
      aria-label={label}
    >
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

export function ExerciseInsights({
  data,
  name,
  type,
  mode,
  timed,
  perSide,
  message,
}: {
  data?: TrainingInsights;
  name?: string;
  type: LoadTrackingTypeValue | null;
  mode: LoadEntryModeValue | null;
  timed: boolean;
  perSide: boolean;
  message?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [weeks, setWeeks] = useState<4 | 8 | 12>(8);
  const load = (n: number | null) =>
    formatLoad(type, mode, n, { blank: "—", legacyWeightKg: n });
  const work = (n: number) =>
    timed ? `${n}s` : `${n} reps${perSide ? " per side" : ""}`;
  const start = data?.first?.best.load;
  const latest = data?.latest?.load;
  const percent =
    type === "KILOGRAM" && start != null && start > 0 && latest != null
      ? ((latest - start) / start) * 100
      : null;
  const resistance = type === "KILOGRAM" || type === "MACHINE_LEVEL";
  const points = data
    ? trainingTrend(data, weeks).flatMap((p) =>
        !resistance || p.load !== null
          ? [{ date: p.date, value: resistance ? p.load! : p.work }]
          : [],
      )
    : [];
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={control}
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
      >
        <ChartNoAxesCombined size={16} aria-hidden="true" /> Insights
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClose={() => trigger.current?.focus({ preventScroll: true })}
        className="m-auto w-[min(94vw,29rem)] max-h-[88dvh] overflow-auto rounded-3xl border bg-card text-foreground backdrop:bg-black/50"
      >
        <header className="sticky top-0 flex items-center justify-between gap-3 border-b bg-card p-4">
          <div>
            <h3 id={heading} className="font-semibold">
              Exercise insights
            </h3>
            <p className="text-sm text-muted-foreground">{name}</p>
          </div>
          <button
            type="button"
            aria-label="Close insights"
            className={control}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </header>
        <div className="space-y-3 p-4">
          {!data?.latest ? (
            <p className="text-sm">No comparable completed sets yet.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-muted p-3">
                  <p>Starting {resistance ? "resistance" : "performance"}</p>
                  <strong>
                    {data.first
                      ? resistance
                        ? load(data.first.best.load)
                        : work(data.first.best.work)
                      : "—"}
                  </strong>
                </div>
                <div className="rounded-xl bg-accent p-3">
                  <p>Latest {resistance ? "resistance" : "performance"}</p>
                  <strong>
                    {resistance
                      ? load(data.latest.load)
                      : work(data.latest.work)}
                  </strong>
                </div>
              </div>
              {percent !== null && (
                <p className="text-sm font-semibold">
                  {percent > 0 ? "+" : ""}
                  {percent.toFixed(1)}% resistance change
                </p>
              )}
              <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label="Chart period"
              >
                {([4, 8, 12] as const).map((period) => (
                  <button
                    type="button"
                    className={control + (weeks === period ? " bg-accent" : "")}
                    key={period}
                    aria-pressed={period === weeks}
                    onClick={() => setWeeks(period)}
                  >
                    {period} weeks
                  </button>
                ))}
              </div>
              <TrendChart
                label={
                  resistance
                    ? "Working resistance"
                    : timed
                      ? "Recorded duration"
                      : "Recorded repetitions"
                }
                points={points}
                weeks={weeks}
                end={data.asOf}
                format={resistance ? load : work}
              />
              <p className="text-sm">
                <strong>Personal record</strong> ·{" "}
                {resistance && data.record
                  ? load(data.record.load)
                  : data.workRecord != null
                    ? work(data.workRecord)
                    : "—"}
              </p>
              {message && (
                <p className="text-sm text-muted-foreground">{message}</p>
              )}
              <p className="text-xs text-muted-foreground">
                Updated {formatDate(data.asOf)} ·{" "}
                <a
                  href="/progress"
                  className="font-semibold text-primary underline"
                >
                  View full progress
                </a>
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
