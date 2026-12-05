import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { ExerciseLibraryManager, type LibraryExercise } from "./exercise-library-manager";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const id = "11111111-1111-4111-8111-111111111111";
const source: LibraryExercise = {
  id, slug: "existing", name: "Existing press", active: true, currentRevisionId: id,
  instructions: "Press", techniqueGuidance: "Stable", techniqueUrl: null,
  defaultTargetReps: 12, defaultRestSeconds: 60, repMode: "TOTAL", loadTrackingType: "KILOGRAM",
  loadEntryMode: "PER_DUMBBELL", loadMultiplier: "2",
  muscles: [{ muscleId: id, role: "PRIMARY", muscle: { name: "Chest", groupName: "Upper body" } }],
  requiredEquipment: [{ equipmentId: id }], media: [], equipment: null,
};
beforeEach(() => {
  refresh.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    const body = JSON.parse(init.body);
    return { ok: true, json: async () => body.action === "preview" ? { input: body.input } : { slug: body.input.slug } };
  }));
});
function setup() {
  return render(<ExerciseLibraryManager exercises={[source]} muscles={[{ id, name: "Chest", groupName: "Upper body" }]} equipment={[{ id, name: "Dumbbells", available: true }]}/>);
}

describe("exercise library administration", () => {
  it("allows typing multiple alternative names and variation tags before preview", async () => {
    setup(); const user=userEvent.setup();
    await user.click(screen.getByRole("button",{name:"Edit"}));
    const dialog=within(screen.getByRole("dialog"));
    await user.type(dialog.getByLabelText("Alternative names (one per line)"),"DB press{Enter}Dumbbell press");
    await user.type(dialog.getByLabelText("Variation tags (comma separated)"),"incline, neutral");
    await user.click(dialog.getByRole("button",{name:"Preview revision"}));
    await waitFor(()=>expect(fetch).toHaveBeenCalledOnce());
    const body=JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(body.input.aliases).toEqual(["DB press","Dumbbell press"]);
    expect(body.input.variationTags).toEqual(["incline","neutral"]);
  });
  it("filters search, status, equipment and missing media", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "absent" } });
    expect(screen.queryByRole("heading", { name: source.name })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Filter missing media"), { target: { value: "video" } });
    expect(screen.getByRole("heading", { name: source.name })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter by equipment"), { target: { value: id } });
    expect(screen.getByRole("heading", { name: source.name })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter by status"), { target: { value: "archived" } });
    expect(screen.queryByRole("heading", { name: source.name })).not.toBeInTheDocument();
  });
  it("previews a new exercise before publishing and refreshing the catalogue", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Create exercise" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Runtime press" } });
    fireEvent.change(dialog.getByLabelText("Slug"), { target: { value: "runtime-press" } });
    fireEvent.click(dialog.getByRole("button", { name: "Preview revision" }));
    await dialog.findByRole("button", { name: "Publish revision" });
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(dialog.getByRole("button", { name: "Publish revision" }));
    await screen.findByText("Exercise revision published.");
    expect(refresh).toHaveBeenCalledOnce();
  });
  it("archives through preview and duplicates into a new stable identity", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByLabelText("Status")).toHaveValue("false");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Close draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    const duplicate = within(screen.getByRole("dialog"));
    expect(duplicate.getByLabelText("Slug")).toHaveValue("existing-copy");
    expect(duplicate.getByLabelText("Slug")).toBeEnabled();
    fireEvent.click(duplicate.getByRole("button", { name: "Preview revision" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const request = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(request.input.exerciseId).toBeUndefined();
    expect(request.input.duplicateFromId).toBe(id);
  });
});
