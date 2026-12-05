import {
  analyseProgramme,
  type BuilderDocument,
  type BuilderProfile,
} from "@/lib/programme-builder";
export function ProgrammeAnalysis({
  document,
  profiles,
  catalogue,
}: {
  document: BuilderDocument;
  profiles: Record<string, BuilderProfile>;
  catalogue: BuilderProfile[];
}) {
  const result = analyseProgramme(document, profiles, catalogue),
    max = Math.max(1, ...result.muscles.map((m) => m.primarySets));
  const groups = new Map<string, number>();
  for (const m of result.muscles)
    groups.set(m.group, (groups.get(m.group) ?? 0) + m.primarySets);
  return (
    <section
      aria-label="Programme analysis"
      className="space-y-4 rounded-2xl border bg-card p-4"
    >
      <div>
        <h2 className="text-xl font-semibold">Programme analysis</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {result.basis}. Estimates use 3 seconds per rep, both sides for
          per-side work, between-set rest and 1 minute per exercise transition.
          Warm-up and cardio are additional.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
        {result.days.map((d) => (
          <div key={d.key} className="rounded-xl border p-3">
            <p className="font-semibold">{d.name}</p>
            <p className="mt-1 text-sm">
              ≈ {d.minutes} min ·{" "}
              {d.kgReps.toLocaleString("en-GB", { maximumFractionDigits: 1 })}{" "}
              planned kg-reps
              {document.weeklySchedule ? ` · ${d.frequency}× / week` : ""}
            </p>
          </div>
        ))}
      </div>
      <div>
        <h3 className="font-semibold">Volume by muscle group</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {[...groups]
            .sort((a, b) => b[1] - a[1])
            .map(([name, sets]) => (
              <li key={name} className="flex justify-between gap-2">
                <span>{name}</span>
                <span>{sets} primary set exposures</span>
              </li>
            ))}
        </ul>
      </div>
      <div>
        <h3 className="font-semibold">
          {document.weeklySchedule
            ? "Weekly muscle coverage"
            : "Muscle coverage per rotation"}
        </h3>
        <p className="my-2 text-xs text-muted-foreground">
          Primary sets and secondary involvement are shown separately.
          Multi-muscle exercises contribute to each listed muscle; these rows
          are not additive totals.
        </p>
        <div className="space-y-3">
          {result.muscles.map((m) => (
            <div key={m.name}>
              <div className="flex justify-between gap-2 text-sm">
                <span>{m.name}</span>
                <span>
                  {m.primarySets} primary · {m.secondarySets} secondary
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(m.primarySets / max) * 100}%` }}
                />
              </div>
              {(m.kgReps > 0 || m.durationSeconds > 0) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.kgReps > 0
                    ? `${m.kgReps.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg-reps`
                    : ""}
                  {m.durationSeconds > 0 ? ` · ${m.durationSeconds}s work` : ""}
                </p>
              )}
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Duration, bodyweight and machine-level sets do not contribute to
          kilogram volume. {result.unknownLoadSets} sets have no planned
          kilogram load.
        </p>
      </div>
      <div>
        <h3 className="font-semibold">Equipment requirements</h3>
        <p className="mt-2 text-sm">
          {result.equipment.join(" · ") || "No equipment required"}
        </p>
      </div>
      {!!result.warnings.length && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <h3 className="font-semibold">Review the programme balance</h3>
          <ul className="mt-2 list-inside list-disc space-y-1">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs">
            Coverage flags are simple set-count comparisons; interpret them
            against the trainee’s goals and limitations.
          </p>
        </div>
      )}
    </section>
  );
}
