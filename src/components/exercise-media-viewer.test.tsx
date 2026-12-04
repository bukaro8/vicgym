import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExerciseMediaViewer } from "./exercise-media-viewer";

let visibility: (entries: { isIntersecting: boolean }[]) => void;
let reduce = false;
beforeEach(() => {
  vi.restoreAllMocks();
  reduce = false;
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: reduce, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  vi.stubGlobal("IntersectionObserver", class { constructor(callback: typeof visibility) { visibility = callback; } observe() {} disconnect() {} });
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: vi.fn(() => null), setItem: vi.fn() } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
const props = { image: { storagePath: "/image-1280.webp", altText: "Exercise illustration" }, videoPath: "/video.mp4" };

describe("exercise media playback", () => {
  it("shows image without a video source until video is selected", () => {
    const { container } = render(<ExerciseMediaViewer {...props}/>);
    act(() => visibility([{ isIntersecting: true }]));
    expect(screen.getByAltText("Exercise illustration")).toBeInTheDocument();
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Video" }));
    const video = container.querySelector("video")!;
    expect(video).toHaveAttribute("src", "/video.mp4");
    expect(video).toHaveAttribute("playsinline");
    expect(video).toHaveAttribute("loop");
    expect(video.muted).toBe(true);
  });
  it("pauses and removes video download source when collapsed or out of view", () => {
    const { container, rerender } = render(<ExerciseMediaViewer {...props}/>);
    act(() => visibility([{ isIntersecting: true }]));
    fireEvent.click(screen.getByRole("button", { name: "Video" }));
    act(() => visibility([{ isIntersecting: false }]));
    expect(container.querySelector("video")).toBeNull();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    act(() => visibility([{ isIntersecting: true }]));
    rerender(<ExerciseMediaViewer {...props} active={false}/>);
    expect(container.querySelector("video")).toBeNull();
  });
  it("respects reduced motion on manual selection", () => {
    reduce = true;
    const { container } = render(<ExerciseMediaViewer {...props}/>);
    act(() => visibility([{ isIntersecting: true }]));
    fireEvent.click(screen.getByRole("button", { name: "Video" }));
    expect(container.querySelector("video")).not.toHaveAttribute("autoplay");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
  it("falls back to the illustration after a video error", () => {
    const { container } = render(<ExerciseMediaViewer {...props}/>);
    act(() => visibility([{ isIntersecting: true }]));
    fireEvent.click(screen.getByRole("button", { name: "Video" }));
    fireEvent.error(container.querySelector("video")!);
    expect(screen.getByAltText("Exercise illustration")).toBeInTheDocument();
  });
});
