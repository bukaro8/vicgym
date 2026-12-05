import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
import { ExternalAiCoaching } from "./external-ai-coaching";
const trainees = [
  { id: "one", email: "one@example.invalid" },
  { id: "two", email: "two@example.invalid" },
];
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());
describe("external coaching workflow", () => {
  it("requires selection, clears another trainee's context and accepts JSON files", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue({
        ok: true,
        json: async () => ({
          prompt: "Prompt for one",
          context: { subject: "selected-trainee" },
        }),
      });
    vi.stubGlobal("fetch", fetcher);
    render(<ExternalAiCoaching trainees={trainees} />);
    expect(
      screen.getByRole("button", { name: "Generate coaching prompt" }),
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Coaching trainee"), {
      target: { value: "one" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Generate coaching prompt" }),
    );
    await screen.findByRole("button", { name: "Copy prompt" });
    fireEvent.change(screen.getByLabelText("Coaching trainee"), {
      target: { value: "two" },
    });
    expect(
      screen.queryByRole("button", { name: "Copy prompt" }),
    ).not.toBeInTheDocument();
    const file = new File(['{"schemaVersion":1}'], "plan.json", {
      type: "application/json",
    });
    Object.defineProperty(file, "text", {
      value: async () => '{"schemaVersion":1}',
    });
    fireEvent.change(screen.getByLabelText("Upload AI programme JSON"), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(screen.getByLabelText("AI programme JSON")).toHaveValue(
        '{"schemaVersion":1}',
      ),
    );
  });
  it("validates before offering draft import and never publishes", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          name: "Proposal",
          exerciseCount: 1,
          days: [{ name: "Upper", exercises: 1 }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ draftId: "draft-id" }),
      });
    vi.stubGlobal("fetch", fetcher);
    render(<ExternalAiCoaching trainees={trainees} />);
    fireEvent.change(screen.getByLabelText("Coaching trainee"), {
      target: { value: "one" },
    });
    fireEvent.change(screen.getByLabelText("AI programme JSON"), {
      target: { value: "{}" },
    });
    expect(
      screen.queryByRole("button", { name: "Import and open draft" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Validate proposal" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Import and open draft" }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/programmes/draft-id"),
    );
    expect(fetcher.mock.calls.map((c) => JSON.parse(c[1].body).action)).toEqual(
      ["validate", "import"],
    );
  });
});

it("shows missing information before allowing generation and preserves review base",async()=>{
 const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({prompt:"Incomplete",context:{},readiness:{readyForGeneration:false,requiredMissing:["Experience level"],otherMissing:[]},baseVersionId:"v-current"})});vi.stubGlobal("fetch",fetcher);
 render(<ExternalAiCoaching trainees={trainees} initialTraineeId="one" initialMode="review"/>);
 expect(screen.getByLabelText("Coaching workflow")).toHaveValue("review");
 fireEvent.click(screen.getByRole("button",{name:"Generate coaching prompt"}));
 expect(await screen.findByRole("alert")).toHaveTextContent("Experience level");expect(screen.getByRole("button",{name:"Copy prompt"})).toBeDisabled();
 expect(fetcher.mock.calls[0][0]).toContain("mode=review");
 expect(screen.getByRole("link",{name:"Manage coaching profile →"})).toHaveAttribute("href","/admin/users/one?tab=profile");
});
