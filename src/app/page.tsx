import { ProgrammeSchedule } from "@/components/programme-schedule";
import { ArrowRight, CalendarDays, ChevronRight, History, Play, RotateCcw, TrendingUp } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { greetingFor } from "@/lib/display";
import { getPrisma } from "@/lib/prisma";
import { getActiveProgramme } from "@/server/active-programme";
import { requireCurrentUser } from "@/server/auth";
import { getOnboardingState } from "@/server/onboarding";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

function startOfLondonWeek(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const dayIndex = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(values.weekday);
  const localMidnight = new Date(`${values.year}-${values.month}-${values.day}T00:00:00Z`);
  localMidnight.setUTCDate(localMidnight.getUTCDate() - Math.max(dayIndex, 0));
  return localMidnight;
}

export default async function Home() {
  const user = await requireCurrentUser();
  if (user.role === "ADMIN") redirect("/admin/requests");
  const prisma = getPrisma();
  const now = new Date();
  const [settings, program, weeklySessions, lastWorkout, activeSession] = await Promise.all([
    prisma.appSettings.findUnique({ where: { userId: user.id } }),
    getActiveProgramme(prisma, user.id),
    prisma.workoutSession.count({ where: { userId: user.id, status: "COMPLETED", completedAt: { gte: startOfLondonWeek(now) } } }),
    prisma.workoutSession.findFirst({ where: { userId: user.id, status: "COMPLETED" }, orderBy: { completedAt: "desc" }, select: { workoutDayNameSnapshot: true, completedAt: true } }),
    prisma.workoutSession.findFirst({ where: { userId: user.id, status: "IN_PROGRESS" }, include: { programVersion: { select: { versionNumber: true, program: { select: { activeVersionId: true } } } } } }),
  ]);
  if (!activeSession && !program && (await getOnboardingState(prisma, user.id)).mode !== "READY" && !await prisma.workoutProgram.findFirst({ where: { userId: user.id }, select: { id: true } })) redirect("/onboarding");
  const version = program?.activeVersion;
  const schedule = version?.weeklySchedule;
  const plannedWorkouts = Array.isArray(schedule) ? schedule.filter((slug) => version?.days.some((day) => day.slug === slug)).length : 0;
  const workoutHref = activeSession
    ? `/workouts/${activeSession.id}`
    : "/workouts";
  const workoutAction = "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-[#bcf74c] px-4 text-base font-bold text-[#101909] transition-colors hover:bg-[#d0ff78] focus-visible:outline-white";

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <h1 className="text-4xl leading-none font-bold tracking-tight sm:text-5xl">
          {greetingFor(now, settings?.timezone)}
        </h1>

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <section className="relative isolate flex min-h-80 flex-col justify-end overflow-hidden rounded-3xl border border-white/15 bg-[#101c16] p-4 text-white sm:min-h-96 sm:p-6" aria-labelledby="programme-card-title">
            <Image src="/brand/workout.webp" alt="" fill sizes="(min-width: 1024px) 680px, 100vw" className="-z-20 object-cover object-[60%_38%]" preload />
            <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#08120e] via-[#08120e]/60 to-transparent" />
            <p className="text-sm font-semibold text-[#b9f6d5]">
              {activeSession ? "Workout in progress" : version ? "Active programme" : "Programme"}
              {program?.isDemo && " · Demo/test data"}
            </p>
            <h2 id="programme-card-title" className="mt-1 text-3xl leading-tight font-black tracking-tight italic sm:text-4xl">
              {activeSession?.workoutDayNameSnapshot ?? program?.name ?? "No active programme"}
            </h2>
            <p className="mt-2 text-sm text-white/80">
              {activeSession
                ? `Programme version ${activeSession.programVersion.versionNumber}.${activeSession.programVersion.program.activeVersionId !== activeSession.programVersionId ? " A newer version applies after this session is finished." : ""}`
                : program?.notice ?? (version ? `${version.days.length} workout ${version.days.length === 1 ? "day" : "days"} · Programme version ${version.versionNumber}` : "Your trainer will activate your programme before your first workout.")}
            </p>
            {activeSession || version ? (
              <Link className={`mt-4 ${workoutAction}`} href={workoutHref}>
                {activeSession ? "Resume workout" : "Start workout"}
                {activeSession ? <RotateCcw className="size-4" aria-hidden="true" /> : <Play className="size-4 fill-current" aria-hidden="true" />}
              </Link>
            ) : (
              <button type="button" disabled className={`mt-4 ${workoutAction} opacity-60`}>Start workout<Play className="size-4 fill-current" aria-hidden="true" /></button>
            )}
            <Link href="/programme" className="mt-2 inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-white hover:underline">
              {program ? "Review programme" : "Programme status"}<ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </section>

          <div className="grid content-start gap-3">
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4" aria-labelledby="week-title">
              <div>
                <h2 id="week-title" className="font-bold">Weekly activity</h2>
                <p className="text-xs text-muted-foreground">Completed workouts</p>
              </div>
              <div className="flex items-center gap-2">
                {Array.from({ length: plannedWorkouts }, (_, index) => (
                  <span key={index} aria-hidden="true" className={`size-2.5 rounded-full ${index < weeklySessions ? "bg-growth" : "bg-muted-foreground/30"}`} />
                ))}
                <span className="text-xl font-bold tabular-nums">{weeklySessions}{plannedWorkouts > 0 && <span className="text-xs font-medium text-muted-foreground"> of {plannedWorkouts} planned</span>}</span>
              </div>
            </section>
            <section className="flex items-start gap-3 rounded-2xl border bg-card p-4" aria-labelledby="last-workout-title">
              <History className="mt-0.5 size-5 shrink-0 text-growth" aria-hidden="true" />
              <div>
                <h2 id="last-workout-title" className="font-bold">Last workout</h2>
                {lastWorkout
                  ? <p className="mt-1 text-sm text-muted-foreground">{lastWorkout.workoutDayNameSnapshot} · {lastWorkout.completedAt?.toLocaleDateString("en-GB")}</p>
                  : <p className="mt-1 text-sm text-muted-foreground">No completed workouts yet</p>}
              </div>
            </section>
            <Link href="/progress" className="flex min-h-16 items-center gap-3 rounded-2xl border border-growth/30 bg-accent px-4 py-3 font-bold hover:border-growth">
              <TrendingUp className="size-5 shrink-0 text-growth" aria-hidden="true" />
              <span className="flex-1">View your progress</span>
              <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {version && <ProgrammeSchedule schedule={schedule} days={version.days} />}
        <section className="mt-5 rounded-2xl border bg-card p-4 sm:p-6" aria-labelledby="rotation-title">
          <div className="flex items-center gap-3">
            <CalendarDays className="size-5 text-growth" aria-hidden="true" />
            <h2 id="rotation-title" className="text-lg font-bold">Workout order</h2>
          </div>
          {version ? (
            <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {version.days.map((day) => (
                <li key={day.id} className="flex items-center gap-3 rounded-xl border bg-background p-3 text-sm font-semibold">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">{day.rotationOrder}</span>
                  {day.name}
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-muted-foreground">No active programme version is available.</p>}
        </section>
      </main>
    </AppShell>
  );
}
