import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MemberExerciseActions } from "./member-exercise-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("finds a typo, shows the replacement's history and only submits after preview", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        activeVersionId: "v2",
        days: [
          { slug: "a", name: "Monday" },
          { slug: "b", name: "Friday" },
        ],
        alternatives: [
          {
            id: "other",
            revisionId: "new",
            name: "Dumbbell curl",
            slug: "curl",
            movement: "curl",
            aliases: [],
            muscles: [],
            equipment: ["Dumbbells"],
            loadTrackingType: "KILOGRAM",
            loadEntryMode: "PER_DUMBBELL",
            measurementType: "REPETITIONS",
            defaultTargetReps: 10,
            defaultRestSeconds: 60,
            previousPerformance: ["Set 1: 6 kg per dumbbell × 8"],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(Response.json({ versionNumber: 2 }));
  vi.stubGlobal("fetch", fetch);
  render(
    <MemberExerciseActions
      versionId="v1"
      exerciseId="original"
      daySlug="a"
      name="Barbell curl"
    />,
  );
  fireEvent.click(screen.getByLabelText("Exercise actions for Barbell curl"));
  fireEvent.click(screen.getByText("Replace exercise"));
  fireEvent.change(await screen.findByLabelText("Apply to"), {
    target: { value: "all" },
  });
  fireEvent.change(screen.getByLabelText("Search alternatives"), {
    target: { value: "dumbell" },
  });
  fireEvent.click(screen.getByText("Dumbbell curl"));
  expect(screen.getByText(/6 kg per dumbbell/)).toBeInTheDocument();
  expect(screen.getByLabelText("Weight per dumbbell (kg)")).toHaveValue(null);
  fireEvent.click(screen.getByText("Preview replacement"));
  expect(screen.getByText("Monday · Friday")).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Confirm programme change"));
  await screen.findByText(/version 2 is active/);
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    allDays: true,
    versionId: "v2",
    replacement: { exerciseId: "other", loadValue: null },
  });
});
