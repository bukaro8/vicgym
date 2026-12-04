import { describe, expect, it } from "vitest";
import { libraryInputSchema, youtubeTutorialUrl } from "@/lib/library-input";

import { validLibraryInput } from "@/test/library-fixture";

describe("library input", () => {
  it("accepts supported measurement semantics and database-only exercises", () => {
    expect(libraryInputSchema.parse(validLibraryInput).slug).toBe("runtime-exercise");
  });
  it("rejects unsupported combinations, overlapping muscles and duplicate equipment", () => {
    expect(libraryInputSchema.safeParse({ ...validLibraryInput, loadTrackingType: "MACHINE_LEVEL", loadEntryMode: "PER_DUMBBELL" }).success).toBe(false);
    expect(libraryInputSchema.safeParse({ ...validLibraryInput, secondaryMuscleIds: [validLibraryInput.primaryMuscleId] }).success).toBe(false);
    expect(libraryInputSchema.safeParse({ ...validLibraryInput, equipmentIds: [validLibraryInput.primaryMuscleId, validLibraryInput.primaryMuscleId] }).success).toBe(false);
  });
  it("normalises YouTube links and rejects unsafe or unrelated links", () => {
    expect(youtubeTutorialUrl("https://youtu.be/abcdefghijk")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    for (const url of ["javascript:alert(1)", "https://youtube.com.evil.test/watch?v=abcdefghijk", "https://youtube.com/watch?v=x", "http://youtu.be/abcdefghijk"]) expect(youtubeTutorialUrl(url)).toBeNull();
  });
});
