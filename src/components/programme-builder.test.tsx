import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { ProgrammeBuilder, type BuilderInitial } from "./programme-builder";
import {
  defaultBuilderSlot,
  type BuilderProfile,
} from "@/lib/programme-builder";
const command = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./programme-manager", () => ({ programmeCommand: command }));
vi.mock("./programme-exercise-picker", () => ({
  ProgrammeExercisePicker: ({
    onChoose,
    catalogue,
  }: {
    onChoose: (v: unknown) => void;
    catalogue: unknown[];
  }) => (
    <button onClick={() => onChoose(catalogue[0])}>Pick test exercise</button>
  ),
}));
const id = "11111111-1111-4111-8111-111111111111",
  day = "22222222-2222-4222-8222-222222222222";
const profile: BuilderProfile = {
  id,
  revisionId: id,
  slug: "plank",
  name: "Plank",
  aliases: [],
  active: true,
  available: true,
  measurementType: "DURATION",
  defaultTargetReps: 12,
  defaultDurationSeconds: 30,
  defaultRestSeconds: 45,
  loadTrackingType: "BODYWEIGHT",
  loadEntryMode: "BODYWEIGHT",
  loadMultiplier: 1,
  repMode: "TOTAL",
  muscles: [],
  equipment: [],
  imagePath: null,
  videoPath: null,
};
function setup(exercises = false) {
  const initial: BuilderInitial = {
    id,
    revision: 1,
    traineeId: id,
    programId: null,
    published: false,
    archived: false,
    document: {
      name: "Test programme",
      slug: "test-programme",
      notes: "",
      weeklySchedule: null,
      days: [
        {
          key: day,
          slug: "day-a",
          name: "Day A",
          exercises: exercises ? [defaultBuilderSlot(profile)] : [],
        },
      ],
    },
  };
  render(
    <ProgrammeBuilder
      initial={initial}
      catalogue={[profile]}
      profiles={{ [id]: profile }}
      trainees={[{ id, email: "trainee@example.invalid" }]}
    />,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  command.mockResolvedValue({ revision: 2 });
});
describe("visual programme builder", () => {
  it("adds duration defaults from the catalogue and saves a database draft", async () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "Add exercise from catalogue" }),
    );
    fireEvent.click(screen.getByText("Pick test exercise"));
    expect(screen.getByLabelText("Work duration (seconds)")).toHaveValue(30);
    expect(screen.getByLabelText("Rest (seconds)")).toHaveValue(45);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(command).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "save",
          document: expect.objectContaining({
            days: [
              expect.objectContaining({
                exercises: [
                  expect.objectContaining({
                    exerciseRevisionId: id,
                    measurementType: "DURATION",
                    targetDurationSeconds: 30,
                  }),
                ],
              }),
            ],
          }),
        }),
      ),
    );
  });
  it("duplicates and reorders days while keeping exercise prescriptions", () => {
    setup(true);
    fireEvent.click(screen.getByRole("button", { name: "Duplicate day" }));
    expect(screen.getByLabelText("Workout day name")).toHaveValue(
      "Day A (copy)",
    );
    expect(
      screen.getAllByRole("button", { name: /exercises/ }).length,
    ).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByLabelText("Move Day A (copy) up"));
    const section = screen.getByRole("heading", { name: "Workout days" })
      .parentElement!.parentElement!;
    expect(
      within(section).getAllByRole("button", { name: /exercises/ })[0],
    ).toHaveTextContent("1. Day A (copy)");
  });
  it("requires reviewed confirmation before immutable publication", async () => {
    setup(true);
    command.mockResolvedValueOnce({
      token: id,
      revision: 1,
      versionNumber: 1,
      activate: false,
      summary: "Review",
      warnings: [],
      changes: { addedDays: [], removedDays: [], renamedDays: [] },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Preview publication" }),
    );
    await screen.findByRole("region", { name: "Publication preview" });
    const publish = screen.getByRole("button", {
      name: "Publish programme version",
    });
    expect(publish).toBeDisabled();
    expect(command).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByLabelText(
        "I reviewed the prescription, trainee and activation choice.",
      ),
    );
    command.mockResolvedValueOnce({ versionNumber: 1 });
    fireEvent.click(publish);
    await waitFor(() =>
      expect(command).toHaveBeenCalledWith({
        action: "publish",
        id,
        revision: 1,
        token: id,
        confirmation: "PUBLISH_PROGRAMME",
      }),
    );
  });
  it("configures recovery days separately from workout duration and rest", () => {
    setup(true);
    fireEvent.click(screen.getByLabelText("Use weekly schedule"));
    expect(screen.getByLabelText("Tuesday training schedule")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Monday training schedule"), {
      target: { value: day },
    });
    expect(screen.getByLabelText("Work duration (seconds)")).toHaveValue(30);
    expect(screen.getByLabelText("Rest (seconds)")).toHaveValue(45);
  });
});
