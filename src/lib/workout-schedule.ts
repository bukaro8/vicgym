import { localDay, shiftDay } from "@/lib/progress-dashboard";

export function readWorkoutSchedule(schedule: unknown): (string | null)[] | null {
  return Array.isArray(schedule) && schedule.length === 7 &&
    schedule.every((slug) => slug === null || typeof slug === "string")
    ? schedule
    : null;
}

export function suggestNextWorkout({
  days,
  schedule,
  lastWorkout,
  now,
  timeZone,
}: {
  days: readonly { slug: string }[];
  schedule: unknown;
  lastWorkout: { slug: string; completedAt: Date } | null;
  now: Date;
  timeZone?: string;
}): { slug: string; when: string | null } | null {
  if (!days.length) return null;

  const week = readWorkoutSchedule(schedule);
  if (week) {
    const today = localDay(now, timeZone);
    const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    const firstOffset = lastWorkout && localDay(lastWorkout.completedAt, timeZone) === today ? 1 : 0;
    for (let offset = firstOffset; offset < firstOffset + 7; offset++) {
      const slug = week[(weekday + offset) % 7];
      if (!slug || !days.some((day) => day.slug === slug)) continue;
      const date = new Date(`${shiftDay(today, offset)}T12:00:00Z`);
      const when = offset === 0 ? "Today" : new Intl.DateTimeFormat("en-GB", {
        weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
      }).format(date);
      return { slug, when };
    }
  }

  const previousIndex = days.findIndex((day) => day.slug === lastWorkout?.slug);
  return { slug: days[(previousIndex + 1) % days.length].slug, when: null };
}
