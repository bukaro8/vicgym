import { weekdays } from "@/lib/programme-builder";
export function ProgrammeSchedule({
  schedule,
  days,
}: {
  schedule: unknown;
  days: Array<{ slug: string; name: string }>;
}) {
  if (
    !Array.isArray(schedule) ||
    schedule.length !== 7 ||
    schedule.some((s) => s !== null && typeof s !== "string")
  )
    return null;
  return (
    <section
      aria-label="Weekly training schedule"
      className="mt-6 rounded-2xl border bg-card p-4"
    >
      <h2 className="font-semibold">Weekly training and recovery</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Follow this plan when practical. You can still choose a different
        workout day.
      </p>
      <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {weekdays.map((day, i) => (
          <li
            key={day}
            className={`rounded-xl border p-3 text-sm ${schedule[i] === null ? "bg-muted/40" : "bg-accent/50"}`}
          >
            <p className="text-xs font-semibold text-muted-foreground">{day}</p>
            <p className="mt-1 font-medium">
              {days.find((d) => d.slug === schedule[i])?.name ?? "Recovery"}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
