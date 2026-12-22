import { describe, expect, it } from "vitest";

import { suggestNextWorkout } from "@/lib/workout-schedule";

const days = [{ slug: "upper" }, { slug: "lower" }];
const schedule = ["upper", null, "lower", null, null, null, null];
const monday = new Date("2026-12-21T12:00:00Z");
const upperDone = { slug: "upper", completedAt: new Date("2026-12-21T08:00:00Z") };

describe("suggestNextWorkout", () => {
  it("suggests today's scheduled workout when the member has yet to train", () => {
    expect(suggestNextWorkout({ days, schedule, lastWorkout: null, now: monday }))
      .toEqual({ slug: "upper", when: "Today" });
  });

  it("looks ahead from a recovery day or after today's workout is complete", () => {
    expect(suggestNextWorkout({ days, schedule, lastWorkout: upperDone, now: monday }))
      .toEqual({ slug: "lower", when: "Wed 23 Dec" });
    expect(suggestNextWorkout({ days, schedule, lastWorkout: upperDone, now: new Date("2026-12-22T12:00:00Z") }))
      .toEqual({ slug: "lower", when: "Wed 23 Dec" });
  });

  it("uses the member's local day and wraps a completed schedule to the next week", () => {
    expect(suggestNextWorkout({
      days,
      schedule: ["upper", null, null, null, null, null, null],
      lastWorkout: { slug: "upper", completedAt: new Date("2026-12-21T08:00:00Z") },
      now: new Date("2026-12-22T01:00:00Z"),
      timeZone: "America/New_York",
    })).toEqual({ slug: "upper", when: "Mon 28 Dec" });
  });

  it("continues the rotation after the previous workout when no schedule is configured", () => {
    expect(suggestNextWorkout({ days, schedule: null, lastWorkout: upperDone, now: monday }))
      .toEqual({ slug: "lower", when: null });
    expect(suggestNextWorkout({ days, schedule: null, lastWorkout: { ...upperDone, slug: "lower" }, now: monday }))
      .toEqual({ slug: "upper", when: null });
  });
});
