import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExerciseCountdown } from "./exercise-countdown";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("runs a work timer separately, pauses and restores using wall-clock time", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.useFakeTimers(); const recorded = vi.fn();
  const { unmount } = render(<ExerciseCountdown setId="duration-set" seconds={30} onRecorded={recorded}/>);
  act(() => vi.advanceTimersByTime(1));
  fireEvent.click(screen.getByText("Start exercise timer"));
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByRole("timer")).toHaveTextContent("20s");
  fireEvent.click(screen.getByText("Pause exercise timer"));
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByRole("timer")).toHaveTextContent("20s");
  unmount();
  render(<ExerciseCountdown setId="duration-set" seconds={30} onRecorded={recorded}/>);
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole("timer")).toHaveTextContent("20s");
  fireEvent.click(screen.getByText("Use elapsed seconds"));
  expect(recorded).toHaveBeenCalledWith(10);
  expect(localStorage.getItem("vicgym:work-timer:duration-set")).toBeTruthy();
});
