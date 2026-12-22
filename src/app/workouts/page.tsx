import { ArrowRight, CirclePlay, FlaskConical, RotateCcw } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { ProgrammeSchedule } from "@/components/programme-schedule";
import { StartWorkoutButton } from "@/components/start-workout-button";
import { getPrisma } from "@/lib/prisma";
import { suggestNextWorkout } from "@/lib/workout-schedule";
import { getActiveProgramme } from "@/server/active-programme";
import { requireCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const user = await requireCurrentUser();
  const prisma = getPrisma();
  const [activeSession, program] = await Promise.all([
    prisma.workoutSession.findFirst({ where: { userId: user.id, status: "IN_PROGRESS" }, include: { programVersion: { select: { versionNumber: true, program: { select: { activeVersionId: true } } } } } }),
    getActiveProgramme(prisma, user.id),
  ]);
  const version = program?.activeVersion;
  let nextWorkout = null;
  if (program && version && !activeSession) {
    const now = new Date();
    const [settings, lastWorkout] = await Promise.all([
      prisma.appSettings.findUnique({ where: { userId: user.id }, select: { timezone: true } }),
      prisma.workoutSession.findFirst({
        where: { userId: user.id, status: "COMPLETED", completedAt: { lte: now }, programVersion: { programId: program.id } },
        orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
        select: { completedAt: true, workoutDay: { select: { slug: true } } },
      }),
    ]);
    nextWorkout = suggestNextWorkout({
      days: version.days,
      schedule: version.weeklySchedule,
      lastWorkout: lastWorkout?.completedAt ? { slug: lastWorkout.workoutDay.slug, completedAt: lastWorkout.completedAt } : null,
      now,
      timeZone: settings?.timezone,
    });
  }

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-7 sm:px-8 sm:py-10">
        <p className="text-sm font-semibold text-primary">Active workout</p>
        <h1 className="mt-1 text-4xl font-bold tracking-tight sm:text-5xl">Choose a workout</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Changes to your programme apply when you start your next workout.{program?.isDemo ? " This programme remains demo/test data." : ""}</p>
        <Link className="mt-3 inline-flex min-h-11 items-center gap-2 font-semibold text-primary" href="/programme">Customise programme and exclusions <ArrowRight className="size-4" aria-hidden="true" /></Link>

        {activeSession ? (
          <section id="current-workout" tabIndex={-1} className="mt-7 scroll-mt-24 rounded-3xl border border-primary/25 bg-accent p-5 sm:p-7">
            <div className="flex items-center gap-2 text-sm font-semibold text-primary"><RotateCcw className="size-4" aria-hidden="true" />In progress · programme version {activeSession.programVersion.versionNumber}</div>
            <h2 className="mt-3 text-2xl font-semibold">{activeSession.workoutDayNameSnapshot}</h2>
            <p className="mt-2 text-sm text-muted-foreground">Started {activeSession.startedAt.toLocaleString("en-GB")}. Only one workout can be active.</p>
            {activeSession.programVersion.program.activeVersionId !== activeSession.programVersionId && <p className="mt-3 rounded-xl border border-primary/20 bg-card/80 p-3 text-sm text-muted-foreground">A newer programme version is active. This workout keeps its original sets, loads, and rest times. The new settings apply to the next session.</p>}
            <Link href={`/workouts/${activeSession.id}`} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground">Resume workout<ArrowRight className="size-4" aria-hidden="true" /></Link>
          </section>
        ) : !version ? (
          <section className="mt-7 rounded-3xl border bg-card p-6">
            <FlaskConical className="size-6 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold">No active programme</h2>
            <p className="mt-2 text-sm text-muted-foreground">Your trainer will activate your programme before you start a session.</p>
          </section>
        ) : (
          <div className="mt-7 grid gap-4 md:grid-cols-2">
            {version.days.map((day) => (
              <article key={day.id} id={`workout-${day.id}`} tabIndex={-1} className="scroll-mt-24 rounded-3xl border bg-card p-5 shadow-sm target:border-primary">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-primary">Rotation {day.rotationOrder}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="text-xl font-semibold">{day.name}</h2>
                      {nextWorkout?.slug === day.slug && (
                        <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">
                          Suggested next{nextWorkout.when && ` · ${nextWorkout.when}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <CirclePlay className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{day.workoutExercises.length} exercises{program.isDemo ? " · demo/test data" : ""}</p>
                <div className="mt-5"><StartWorkoutButton workoutDayId={day.id} /></div>
              </article>
            ))}
          </div>
        )}

        {version && (
          <ProgrammeSchedule schedule={version.weeklySchedule} days={version.days.map((day) => ({
            slug: day.slug,
            name: day.name,
            href: activeSession
              ? activeSession.workoutDayId === day.id ? "#current-workout" : `/programme#workout-${day.id}`
              : `#workout-${day.id}`,
          }))} />
        )}
      </main>
    </AppShell>
  );
}
