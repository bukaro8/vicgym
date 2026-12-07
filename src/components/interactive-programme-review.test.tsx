import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { defaultBuilderSlot, type BuilderProfile } from "@/lib/programme-builder";
import { InteractiveProgrammeReview } from "./interactive-programme-review";

const profile: BuilderProfile = { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), slug: "press", name: "Press", aliases: [], active: true, available: true, measurementType: "REPETITIONS", defaultTargetReps: 10, defaultDurationSeconds: null, defaultRestSeconds: 60, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", loadMultiplier: 2, repMode: "TOTAL", muscles: [], equipment: [], imagePath: null, videoPath: null };
it("edits proposed cards, recalculates totals, undoes removal and saves only a draft", async () => {
  const slot = defaultBuilderSlot(profile);
  const document = { name: "AI plan", slug: "ai-plan", notes: "", weeklySchedule: null, days: [{ key: crypto.randomUUID(), slug: "upper", name: "Upper", exercises: [slot] }] };
  const save = vi.fn().mockResolvedValue(undefined), dirty = vi.fn();
  render(<InteractiveProgrammeReview data={{ document, previous: structuredClone(document), catalogue: [profile], profiles: {} }} versionNumber={2} busy={false} onDirty={dirty} onSave={save} />);
  fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
  fireEvent.change(screen.getByLabelText("Sets", { exact: true }), { target: { value: "5" } });
  expect(screen.getByText("Administrator adjusted")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save changes and review" })).toBeEnabled();
  const previous = screen.getByText("Previous · exercise 1").parentElement!;
  expect(within(previous).queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(dirty).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Save changes and review" }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].days[0].exercises[0].sets).toBe(5);
  fireEvent.click(screen.getByRole("button", { name: /^Remove$/ }));
  expect(screen.getAllByText("0", { selector: "p.text-lg" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Undo last change" }));
  expect(screen.getByRole("button", { name: /^Edit$/ })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Restore original AI proposal" }));
  expect(screen.queryByText("Administrator adjusted")).not.toBeInTheDocument();
  expect(save).toHaveBeenCalledOnce();
});
