import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { weekdays } from "@/lib/programme-builder";
import { readWorkoutSchedule } from "@/lib/workout-schedule";

export function ProgrammeSchedule({
  schedule,
  days,
}: {
  schedule: unknown;
  days: Array<{ slug: string; name: string; href: string }>;
}) {
  const week = readWorkoutSchedule(schedule);
  if (!week) return null;

  return (
    <section aria-label="Weekly training schedule" className="mt-6 rounded-2xl border bg-card p-4">
      <h2 className="font-semibold">Weekly training and recovery</h2>
      <p className="mt-1 text-xs text-muted-foreground">Select a training day to view its workout.</p>
      <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {weekdays.map((weekday, index) => {
          const workout = days.find((day) => day.slug === week[index]);
          return (
            <li key={weekday} className="min-w-0">
              {workout ? (
                <Link href={workout.href} className="flex h-full items-start justify-between gap-1 rounded-xl border bg-accent/50 p-3 text-sm hover:border-primary">
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-muted-foreground">{weekday}</span>
                    <span className="mt-1 block break-words font-semibold text-primary">{workout.name}</span>
                  </span>
                  <ChevronRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                </Link>
              ) : (
                <div className="h-full rounded-xl border bg-muted/40 p-3 text-sm">
                  <p className="text-xs font-semibold text-muted-foreground">{weekday}</p>
                  <p className="mt-1 font-medium">Recovery</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
