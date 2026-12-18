import { AppShell } from "@/components/app-shell";
import { TrainingCoach } from "@/components/training-coach";
import { TrainingSettingsForm } from "@/components/training-settings";
import { getPrisma } from "@/lib/prisma";
import { loadInputLabel } from "@/lib/load-tracking";
import { readTrainingSettings } from "@/lib/training-config";
import { getActiveProgramme } from "@/server/active-programme";
import { requireCurrentUser } from "@/server/auth";
import { trainingReview } from "@/server/training-review";
import { trainingUsage } from "@/server/openai-training";

export const dynamic = "force-dynamic";
export default async function TrainingPage() {
  const user = await requireCurrentUser();
  const db = getPrisma();
  const [stored, active, review, usage] = await Promise.all([
    db.appSettings.findUnique({
      where: { userId: user.id },
      select: { trainingSettings: true },
    }),
    getActiveProgramme(db, user.id),
    trainingReview(db, user.id),
    trainingUsage(db, user.id),
  ]);
  const settings = readTrainingSettings(stored?.trainingSettings);
  const exercises = new Map(
    (active?.activeVersion?.days ?? [])
      .flatMap((d) => d.workoutExercises)
      .filter((e) => e.exerciseRevisionId)
      .map((e) => {
        const snapshot = e.exerciseRevision?.snapshot as {
          equipment?: { name: string }[];
        } | null;
        return [
          e.exerciseId,
          {
            exerciseId: e.exerciseId,
            revisionId: e.exerciseRevisionId!,
            name: e.exercise.name,
            loadLabel: loadInputLabel(
              e.loadTrackingTypeSnapshot,
              e.loadEntryModeSnapshot,
            ),
            equipment: snapshot?.equipment?.map((m) => m.name) ?? [],
          },
        ];
      }),
  );
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-8">
        <h1 className="text-3xl font-semibold">Training</h1>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <TrainingSettingsForm
            initial={settings}
            options={[...exercises.values()]}
          />
          <div>
            <section className="space-y-3 rounded-2xl border bg-card p-4">
              <h2 className="text-lg font-semibold">Weekly muscle workload</h2>
              <p className="text-sm text-muted-foreground">
                Working sets by pinned muscle role. A set can count for several
                muscles. Older unclassified sets are shown separately.
              </p>
              {review.muscles.length === 0 && (
                <p className="text-sm">
                  No completed sets in this week or last week.
                </p>
              )}
              <ul className="divide-y">
                {review.muscles.map((m) => (
                  <li key={m.name} className="py-2 text-sm">
                    <strong>{m.name}</strong>
                    <p>
                      {m.primary} primary · {m.secondary} secondary ·{" "}
                      {m.unclassified} unclassified
                    </p>
                    <p className="text-muted-foreground">
                      Prior week · {m.previousPrimary} primary ·{" "}
                      {m.previousSecondary} secondary
                    </p>
                    {m.exercises.length > 1 && (
                      <p className="text-muted-foreground">
                        Overlapping work · {m.exercises.join(", ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {!!review.trends.length && (
                <div className="border-t pt-2 text-sm">
                  <h3 className="font-semibold">Comparable performance</h3>
                  <ul>
                    {review.trends.map((trend, i) => (
                      <li key={i}>
                        {trend.exercise} · {trend.comparison}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!!review.overlapReview.length && (
                <p className="rounded-xl bg-muted p-3 text-sm">
                  Review overlapping work for {review.overlapReview.join(", ")}.
                  Logged working sets rose while some comparable performances
                  held steady or fell. Review effort and exercise order before
                  changing volume.
                </p>
              )}
            </section>
            <TrainingCoach
              configured={usage.configured}
              enabled={settings.aiConsent}
            />
            <p className="mt-2 text-xs text-muted-foreground">
              {usage.model} · {usage.month} UTC · {usage.inputTokens} input /{" "}
              {usage.outputTokens} output tokens · $
              {usage.estimatedUsd.toFixed(3)} estimated or reserved on this
              account
            </p>
          </div>
        </div>
      </main>
    </AppShell>
  );
}
