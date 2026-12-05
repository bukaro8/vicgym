import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { CatalogueBrowser } from "./catalogue-browser";
import type { LibraryExercise } from "./exercise-library-manager";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const records = Array.from({ length: 61 }, (_, i) => ({
  id: `id-${i}`,
  slug: `exercise-${i}`,
  name: `Exercise ${String(i).padStart(2, "0")}`,
  active: true,
  currentRevisionId: null,
  aliases: i === 60 ? ["Special alternative"] : [],
  muscles: [],
  requiredEquipment: [],
  media: [],
  equipment: null,
  repMode: "TOTAL",
  loadTrackingType: "BODYWEIGHT",
  loadEntryMode: "BODYWEIGHT",
  loadMultiplier: 1,
  defaultRestSeconds: 60,
  defaultTargetReps: 12,
  instructions: null,
  techniqueGuidance: null,
  techniqueUrl: null,
})) as LibraryExercise[];
function setup(ownerId?: string) {
  return render(
    <CatalogueBrowser
      exercises={records}
      muscles={[]}
      equipment={[]}
      ownerId={ownerId}
      busy={false}
      onEdit={vi.fn()}
    />,
  );
}
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});
describe("compact catalogue browsing", () => {
  it("renders 25 rows by default, supports 50/100 and navigates", () => {
    setup();
    expect(screen.getAllByRole("article")).toHaveLength(25);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Exercises per page"), {
      target: { value: "50" },
    });
    expect(screen.getAllByRole("article")).toHaveLength(50);
    fireEvent.change(screen.getByLabelText("Exercises per page"), {
      target: { value: "100" },
    });
    expect(screen.getAllByRole("article")).toHaveLength(61);
  });
  it("searches aliases and clears selection when filters change", () => {
    setup();
    fireEvent.click(screen.getByLabelText("Select this page"));
    expect(screen.getByText(/25 selected/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search exercises"), {
      target: { value: "Special alternative" },
    });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText(/0 selected/)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Exercise 60" }),
    ).toBeInTheDocument();
  });
  it("selects all matching records beyond the current page", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "Select all 61 matching" }),
    );
    expect(screen.getByText(/61 selected/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Permanently delete selected" }),
    ).toBeEnabled();
  });
  it("persists sort/filter preferences for the same administrator", () => {
    const first = setup("admin");
    fireEvent.change(screen.getByLabelText("Sort exercises"), {
      target: { value: "name-desc" },
    });
    fireEvent.change(screen.getByLabelText("Search exercises"), {
      target: { value: "Exercise 6" },
    });
    first.unmount();
    setup("admin");
    expect(screen.getByLabelText("Search exercises")).toHaveValue("Exercise 6");
    expect(screen.getByLabelText("Sort exercises")).toHaveValue("name-desc");
    expect(
      within(screen.getByRole("article")).getByRole("heading"),
    ).toHaveTextContent("Exercise 60");
  });
});
