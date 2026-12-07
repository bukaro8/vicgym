import { expect, it } from "vitest";
import { matchesCatalogueSearch } from "./catalogue-search";
const fields = ["Incline Dumbbell Press", "Chest", "Free weights", "Pectorals"];
it("matches multiple partial terms across name, muscle and equipment", () => {
  expect(matchesCatalogueSearch("INCL chest", fields)).toBe(true);
  expect(matchesCatalogueSearch("dumbbell chest", fields)).toBe(true);
  expect(matchesCatalogueSearch("free pector", fields)).toBe(true);
  expect(matchesCatalogueSearch("dumbbell back", fields)).toBe(false);
});
it("tolerates a missing character, substitution and transposition", () => {
  for (const query of ["inclne chest", "inclien press", "dumbell chset", "incline presz"]) expect(matchesCatalogueSearch(query, fields)).toBe(true);
  expect(matchesCatalogueSearch("squat chest", fields)).toBe(false);
});
