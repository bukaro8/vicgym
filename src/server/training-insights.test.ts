import { expect, it, vi } from "vitest";
import { prepareTrainingInsights } from "./training-insights";
import type { OfflineExercise } from "@/lib/offline-types";

it("uses only actual completed comparable sets and keeps replacement identities separate", async () => {
  const definition = {
    name: "Press",
    repMode: "TOTAL",
    loadMultiplier: 2,
    equipment: [{ id: "bench" }, { id: "dumbbells" }],
  };
  const row = {
    exerciseId: "press",
    exerciseRevisionId: "verified",
    measurementType: "REPETITIONS",
    loadTrackingTypeSnapshot: "KILOGRAM",
    loadEntryModeSnapshot: "PER_DUMBBELL",
    exerciseRevision: {
      id: "verified",
      provenance: "VERIFIED",
      snapshot: definition,
      createdAt: new Date("2026-12-01"),
    },
    workoutSession: {
      id: "last",
      startedAt: new Date("2026-12-10"),
      completedAt: new Date("2026-12-10"),
    },
    setLogs: [
      {
        setNumber: 1,
        measurementType: "REPETITIONS",
        actualReps: 10,
        loadValue: 16,
        effort: "MODERATE",
      },
    ],
  };
  const findMany = vi.fn().mockResolvedValue([
    {
      ...row,
      workoutSession: { id: "skipped", completedAt: new Date("2026-12-12") },
      setLogs: [],
    },
    {
      ...row,
      workoutSession: { id: "unknown", completedAt: new Date("2026-12-11") },
      setLogs: [{ ...row.setLogs[0], actualReps: null }],
    },
    {
      ...row,
      exerciseRevision: {
        provenance: "RECONSTRUCTED",
        createdAt: new Date("2026-12-14"),
      },
    },
    {
      ...row,
      exerciseRevisionId: "different-equipment",
      exerciseRevision: {
        ...row.exerciseRevision,
        id: "different-equipment",
        snapshot: { ...definition, equipment: [{ id: "different-bench" }] },
      },
    },
    { ...row, loadEntryModeSnapshot: "TOTAL_LOAD" },
    { ...row, exerciseId: "different-press" },
    {
      ...row,
      exerciseRevisionId: "same-equipment",
      exerciseRevision: {
        ...row.exerciseRevision,
        id: "same-equipment",
        snapshot: {
          ...definition,
          equipment: [...definition.equipment].reverse(),
        },
      },
      workoutSession: {
        id: "previous",
        startedAt: new Date("2026-12-07"),
        completedAt: new Date("2026-12-07"),
      },
    },
    row,
  ]);
  const active = {
    exerciseId: "press",
    exerciseRevisionId: "verified",
    measurementType: "REPETITIONS",
    loadTrackingType: "KILOGRAM",
    loadEntryMode: "PER_DUMBBELL",
  } as OfflineExercise;
  const replaced = { ...active, exerciseId: "replacement" };
  await prepareTrainingInsights(
    {
      exerciseSession: { findMany },
      exerciseRevision: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: "verified", exerciseId: "press", snapshot: definition },
          ]),
      },
    } as never,
    "member",
    [active, replaced],
  );
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        setLogs: { some: { completedAt: { not: null } } },
        workoutSession: {
          userId: "member",
          status: "COMPLETED",
          completedAt: { not: null },
        },
      }),
      select: expect.objectContaining({
        setLogs: expect.objectContaining({
          where: { completedAt: { not: null } },
        }),
      }),
    }),
  );
  expect(active.insights?.last?.date).toBe("2026-12-10T00:00:00.000Z");
  expect(active.insights?.last?.sets).toEqual([
    { number: 1, load: 16, work: 10, effort: "MODERATE" },
  ]);
  expect(active.insights?.previous?.load).toBe(16);
  expect(replaced.insights).toBeUndefined();
});
