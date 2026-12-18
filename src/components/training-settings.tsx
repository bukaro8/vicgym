"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TrainingSettings } from "@/lib/training-config";

type Option = {
  exerciseId: string;
  revisionId: string;
  name: string;
  loadLabel: string | null;
  equipment: string[];
};
const control =
  "min-h-11 min-w-0 rounded-xl border bg-background px-3 py-2 text-sm";
const heading = "text-lg font-semibold";
export function TrainingSettingsForm({
  initial,
  options,
}: {
  initial: TrainingSettings;
  options: Option[];
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const [choice, setChoice] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = options.find((option) => option.exerciseId === choice);
  const saved = settings.exercises.find(
    (e) => e.exerciseId === choice && e.revisionId === selected?.revisionId,
  );
  async function save(body: object) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/training/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      setSettings(value);
      setNotice("Training settings saved.");
      router.refresh();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not save training settings.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <form
        className="space-y-3 rounded-2xl border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void save({
            action: "settings",
            settings: {
              objective: data.get("objective"),
              exposures: Number(data.get("exposures")),
              minimumRir: Number(data.get("minimumRir")),
              breakDays: Number(data.get("breakDays")),
              maxKgStepPercent: Number(data.get("maxKgStepPercent")),
              minimumRecoveryHours: Number(data.get("minimumRecoveryHours")),
            },
          });
        }}
      >
        <h2 className={heading}>Progression settings</h2>
        <label className="grid gap-1 text-sm">
          Training objective
          <select
            className={control}
            name="objective"
            defaultValue={settings.objective}
          >
            <option value="GENERAL">General fitness</option>
            <option value="STRENGTH">Strength</option>
            <option value="HYPERTROPHY">Hypertrophy</option>
          </select>
        </label>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm">
            Progression thresholds
          </summary>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["exposures", "Comparable workouts", 2, 6],
                ["minimumRir", "Minimum reps in reserve", 1, 4],
                ["breakDays", "Training break (days)", 7, 90],
                ["maxKgStepPercent", "Maximum kilogram step (%)", 1, 25],
                ["minimumRecoveryHours", "Minimum interval (hours)", 0, 96],
              ] as const
            ).map(([key, label, min, max]) => (
              <label key={key} className="grid gap-1 text-sm">
                {label}
                <input
                  className={control}
                  name={key}
                  type="number"
                  required
                  min={min}
                  max={max}
                  defaultValue={settings[key]}
                />
              </label>
            ))}
          </div>
        </details>
        <button className={control} disabled={busy}>
          Save progression settings
        </button>
      </form>
      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <h2 className={heading}>Exercise targets and equipment</h2>
        <label className="grid gap-1 text-sm">
          Programme exercise
          <select
            className={control}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">Choose an exercise</option>
            {options.map((e) => (
              <option key={e.exerciseId} value={e.exerciseId}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <form
            key={selected.revisionId}
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const loads = String(data.get("loads") ?? "")
                .split(/[ ,;\n]+/)
                .filter(Boolean)
                .map(Number);
              if (loads.some((n) => !Number.isFinite(n))) {
                setNotice(
                  "Enter available resistance values as numbers separated by commas.",
                );
                return;
              }
              void save({
                action: "exercise",
                config: {
                  exerciseId: selected.exerciseId,
                  revisionId: selected.revisionId,
                  minReps: Number(data.get("min")),
                  maxReps: Number(data.get("max")),
                  pattern: data.get("pattern"),
                  loads,
                },
              });
            }}
          >
            <p className="text-sm text-muted-foreground">
              {selected.equipment.join(", ") || "No required equipment"}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(["min", "max"] as const).map((key) => (
                <label key={key} className="grid gap-1 text-sm">
                  {key === "min" ? "Minimum reps" : "Maximum reps"}
                  <input
                    className={control}
                    name={key}
                    type="number"
                    min={1}
                    max={100}
                    required
                    defaultValue={
                      key === "min"
                        ? (saved?.minReps ?? 8)
                        : (saved?.maxReps ?? 12)
                    }
                  />
                </label>
              ))}
            </div>
            <label className="grid gap-1 text-sm">
              Set pattern
              <select
                className={control}
                name="pattern"
                defaultValue={saved?.pattern ?? "STRAIGHT"}
              >
                <option value="STRAIGHT">Straight sets</option>
                <option value="PYRAMID">Pyramid sets</option>
                <option value="REVERSE_PYRAMID">Reverse pyramid sets</option>
              </select>
            </label>
            {selected.loadLabel && (
              <label className="grid gap-1 text-sm">
                Confirmed resistance values · {selected.loadLabel}
                <textarea
                  className={control}
                  name="loads"
                  maxLength={1500}
                  defaultValue={saved?.loads.join(", ") ?? ""}
                  placeholder="Enter available values separated by commas"
                />
                <span className="text-muted-foreground">
                  VicGym uses this list for available steps and the upper limit.
                </span>
              </label>
            )}
            <button className={control} disabled={busy}>
              Save exercise targets
            </button>
          </form>
        )}
      </section>
      <section className="space-y-2 rounded-2xl border bg-card p-4">
        <h2 className={heading}>Recovery check-in</h2>
        <p className="text-sm text-muted-foreground">
          Self-reported · used for the next 24 hours. Rest intervals and fatigue
          indicators are estimates or targets.
        </p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["READY", "Ready"],
              ["TIRED", "Tired"],
              ["DELOAD", "Deload"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={settings.recovery === value}
              className={`${control} ${settings.recovery === value ? "bg-accent" : ""}`}
              disabled={busy}
              onClick={() => save({ action: "recovery", recovery: value })}
            >
              {label}
            </button>
          ))}
        </div>
        {settings.recoveryAt && (
          <p className="text-xs text-muted-foreground">
            Last recorded{" "}
            <time dateTime={settings.recoveryAt}>
              {new Date(settings.recoveryAt).toLocaleString("en-GB", {
                timeZone: "Europe/London",
              })}
            </time>
          </p>
        )}
      </section>
      <section
        id="coaching-consent"
        className="space-y-2 rounded-2xl border bg-card p-4"
      >
        <h2 className={heading}>AI coaching consent</h2>
        <p className="text-sm">
          If enabled, each coaching request sends recent exercise and set
          summaries, effort and discomfort ratings, and any question you enter
          to OpenAI. Keep identifying information out of your questions.
        </p>
        <button
          className={control}
          disabled={busy}
          onClick={() =>
            save({ action: "consent", allowed: !settings.aiConsent })
          }
        >
          {settings.aiConsent
            ? "Withdraw consent"
            : "Enable AI coaching and consent"}
        </button>
      </section>
      <p role="status" className="text-sm">
        {notice}
      </p>
    </section>
  );
}
