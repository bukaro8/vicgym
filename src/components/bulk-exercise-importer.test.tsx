import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BulkExerciseImporter } from "./bulk-exercise-importer";
import { validLibraryInput } from "@/test/library-fixture";
const mocks = vi.hoisted(() => ({ open: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/bulk-exercise-zip", () => ({ openBulkPackage: mocks.open }));
vi.mock("@/lib/cloudinary-upload", () => ({ uploadCloudinary: mocks.upload }));
const preview = { input: validLibraryInput, issues: [], warnings: [], candidates: [], classification: "New exercise", existingImage: false, existingVideo: false, before: null };
const newItem = { id: "item", sourceId: "source", status: "READY", approved: false, preview, imageAssetId: null, videoAssetId: null, error: null, result: null };
const initial = { id: "batch", name: "Fixture package", packageHash: "hash", createdAt: "2026-12-05", items: [newItem] };
let batch: typeof initial;
let calls: Array<Record<string, unknown>>;
beforeEach(() => {
  vi.clearAllMocks(); batch = structuredClone(initial); calls = [];
  mocks.open.mockResolvedValue({ hash: "hash", manifest: { exercises: [{ sourceId: "source", image: { path: "media/image.jpg" } }] }, read: vi.fn().mockResolvedValue(new File(["jpg"], "image.jpg")), close: vi.fn() });
  mocks.upload.mockResolvedValue({ id: "asset", storagePath: "https://res.cloudinary.com/fixture/image.webp", byteSize: 123 });
  vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
    if (!options?.method) return { ok: true, json: async () => calls.length ? [structuredClone(batch)] : [] };
    const body = JSON.parse(options.body); calls.push(body);
    if (body.action === "preview") return { ok: true, json: async () => structuredClone(batch) };
    if (body.action === "approve") batch.items.forEach((i) => { if (body.ids.includes(i.id)) i.approved = true; });
    if (body.action === "assets") Object.assign(batch.items[0], body.assets);
    if (body.action === "publish") batch.items[0].status = "DONE";
    return { ok: true, json: async () => ({}) };
  }));
});
async function load() {
  render(<BulkExerciseImporter />);
  await screen.findByText("No registered imports.");
  const input = document.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File(["zip"], "fixture.zip")] } });
  await screen.findByRole("heading", { name: "Fixture package" });
}
describe("bulk importer approval workflow", () => {
  it("never uploads or publishes during package preview", async () => {
    await load();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(calls.map((c) => c.action)).toEqual(["preview"]);
    expect(screen.getByRole("button", { name: "Import / retry approved exercises" })).toBeDisabled();
  });
  it("requires selection and approval before direct media upload and publication", async () => {
    await load(); const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Select all validated" }));
    await user.click(screen.getByRole("button", { name: "Approve selected (1)" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Import / retry approved exercises" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Import / retry approved exercises" }));
    await waitFor(() => expect(calls.some((c) => c.action === "publish")).toBe(true));
    expect(calls.map((c) => c.action)).toEqual(["preview", "approve", "assets", "publish"]);
    expect(mocks.upload).toHaveBeenCalledOnce();
  });
  it("resumes with checkpointed assets without uploading them again", async () => {
    batch.items[0].approved = true; batch.items[0].imageAssetId = "asset" as never;
    await load();
    await userEvent.click(screen.getByRole("button", { name: "Import / retry approved exercises" }));
    await waitFor(() => expect(calls.some((c) => c.action === "publish")).toBe(true));
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
