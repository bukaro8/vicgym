import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";
import { ExerciseThumbnail } from "./exercise-thumbnail";
it("falls back from local derivative to original and resets when media changes", () => {
  const { rerender } = render(<ExerciseThumbnail path="/media/exercises/press-1280.webp" name="Press" />);
  expect(screen.getByAltText("Press illustration")).toHaveAttribute("src", "/media/exercises/press-640.webp");
  fireEvent.error(screen.getByAltText("Press illustration"));
  expect(screen.getByAltText("Press illustration")).toHaveAttribute("src", "/media/exercises/press-1280.webp");
  fireEvent.error(screen.getByAltText("Press illustration"));
  expect(screen.queryByRole("img", { name: "Press illustration" })).not.toBeInTheDocument();
  rerender(<ExerciseThumbnail path="https://res.cloudinary.com/demo/image/upload/v1/new.webp" name="Press" />);
  expect(screen.getByAltText("Press illustration")).toHaveAttribute("src", "https://res.cloudinary.com/demo/image/upload/v1/new.webp");
});
