import Link from "next/link";
import { Activity, CalendarCheck, ChevronRight, Clock3, Dumbbell } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { MuscleRadar, TrainingActivityChart } from "@/components/progress-dashboard-charts";
import { coachingDurationNote } from "@/lib/coaching-duration";
import { dashboardRange, dashboardRanges } from "@/lib/progress-dashboard";
import { getPrisma } from "@/lib/prisma";
import { requireCurrentUser } from "@/server/auth";
import { getProgressDashboard } from "@/server/progress-dashboard";

export const dynamic = "force-dynamic";

const rangeDescriptions = {
  week: "This Monday–Sunday week",
  month: "Last 30 days",
  "6months": "Last 26 weeks",
  all: "All completed history",
};

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  const user = await requireCurrentUser();
  const range = dashboardRange((await searchParams).range);
  const data = await getProgressDashboard(getPrisma(), user.id, range);
  const { completed, target } = data.consistency;
  const hours = Math.floor(data.totals.minutes / 60);
  const minutes = data.totals.minutes % 60;

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Your progress</h1>
        <nav aria-label="Progress time range" className="mt-5 grid max-w-xl grid-cols-4 gap-1 rounded-2xl border bg-card p-1">
          {dashboardRanges.map((item) => (
            <Link key={item.value} href={`/progress?range=${item.value}`} aria-current={range === item.value ? "page" : undefined} className="flex min-h-11 items-center justify-center rounded-xl px-1 text-sm font-semibold text-muted-foreground hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">{item.label}</Link>
          ))}
        </nav>
        <p className="mt-2 text-xs text-muted-foreground">{rangeDescriptions[range]} · Europe/London</p>
        {!data.totals.workouts && (
          <section className="mt-4 rounded-2xl border border-dashed bg-card p-4">
            <h2 className="flex items-center gap-2 font-semibold"><Activity className="size-5 text-growth" aria-hidden="true" />No completed workouts in this range</h2>
            <p className="mt-1 text-sm text-muted-foreground">Your charts fill in as you finish workouts. Try a longer range to see earlier training.</p>
          </section>
        )}
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <TrainingActivityChart key={range} buckets={data.activity} unit={data.unit} totalSets={data.totals.sets} />
          <div className="grid content-start gap-3">
            <section aria-label="Training summary" className="grid grid-cols-2 gap-3">
              <article className="rounded-2xl border bg-card p-4">
                <Dumbbell className="size-5 text-growth" aria-hidden="true" />
                <p className="mt-2 text-3xl font-black text-primary tabular-nums">{data.totals.workouts}</p>
                <p className="text-sm text-muted-foreground">Workouts completed</p>
              </article>
              <article className="rounded-2xl border bg-card p-4">
                <Clock3 className="size-5 text-growth" aria-hidden="true" />
                <p className="mt-2 text-3xl font-black text-primary tabular-nums">{hours ? `${hours}h ${minutes}m` : `${minutes}m`}</p>
                <p className="text-sm text-muted-foreground">Recorded training time</p>
              </article>
              <article className="col-span-2 rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <CalendarCheck className="size-5 text-growth" aria-hidden="true" />
                  <h2 className="flex-1 font-bold">Workouts this week</h2>
                  <p className="font-bold text-primary tabular-nums">{completed}{target ? <span className="text-xs font-medium text-muted-foreground"> of {target} goal</span> : ""}</p>
                </div>
                {target && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full bg-growth" style={{ width: `${Math.min(100, completed / target * 100)}%` }} /></div>}
              </article>
            </section>
            <Link href="/exercises" className="flex min-h-14 items-center justify-between gap-2 rounded-2xl border border-growth/30 bg-accent p-4 text-sm font-semibold hover:border-growth">
              Browse exercises and individual history <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="mt-4"><MuscleRadar muscles={data.muscles}/></div>
        <p className="mt-4 text-xs leading-5 text-muted-foreground">{coachingDurationNote} Excluded sessions: {data.excludedDurationSessions ?? 0}. Only completed workouts and sets are included.</p>
      </main>
    </AppShell>
  );
}
