import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TrainingCoach } from "./training-coach";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [502, "text/html", "<!DOCTYPE html>", "could not reach the coaching service"],
  [
    200,
    "application/json",
    "<!DOCTYPE html>",
    "could not reach the coaching service",
  ],
  [401, "text/html", "<!DOCTYPE html>", "Sign in again"],
  [429, "text/html", "<!DOCTYPE html>", "Too many coaching requests"],
  [
    503,
    "application/json",
    '{"error":"OpenAI rejected the server credentials."}',
    "rejected the server credentials",
  ],
] as const)(
  "shows a useful message for HTTP %s with %s",
  async (status, type, body, message) => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(body, {
        status,
        headers: { "Content-Type": type },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    render(<TrainingCoach configured enabled />);
    fireEvent.click(screen.getByText("Review training patterns"));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(fetch).toHaveBeenCalledWith(
      "/api/training/coaching",
      expect.objectContaining({ redirect: "manual" }),
    );
  },
);
