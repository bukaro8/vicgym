import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExerciseBrowser, type ExerciseBrowseEntry } from "./exercise-browser";
const entry: ExerciseBrowseEntry = { id: "press", slug: "press", name: "Incline Dumbbell Press", aliases: ["Upper chest press"], defaultTargetReps: 12, media: [], equipment: null, equipmentNames: ["Dumbbells"], muscles: [{ role: "PRIMARY", muscle: { name: "Pectorals", groupName: "Chest" } }] };
it("filters live across exercise, muscle and equipment, and clears filters", () => {
  render(<ExerciseBrowser exercises={[entry, { ...entry, id: "row", slug: "row", name: "Cable Row", aliases: [], equipmentNames: ["Cable"], muscles: [{ role: "PRIMARY", muscle: { name: "Lats", groupName: "Back" } }] }]} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "inclne CHEST" } });
  expect(screen.getByRole("status")).toHaveTextContent("1 exercise");
  expect(screen.getByRole("link", { name: /Incline Dumbbell/ })).toHaveAttribute("href", "/exercises/press");
  fireEvent.change(screen.getByLabelText("Equipment", { exact: true }), { target: { value: "Cable" } });
  expect(screen.getByRole("status")).toHaveTextContent("0 exercises");
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("status")).toHaveTextContent("2 exercises");
  fireEvent.change(screen.getByLabelText("Muscle group"), { target: { value: "Back" } });
  expect(screen.getByRole("link", { name: /Cable Row/ })).toBeVisible();
  expect(screen.queryByRole("link", { name: /Incline Dumbbell/ })).not.toBeInTheDocument();
});
