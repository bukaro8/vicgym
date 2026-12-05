import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  getOnboardingState: vi.fn(),
  redirect: vi.fn(),
  db: { appSettings: {findUnique: vi.fn()}, workoutSession: {count: vi.fn(),findFirst: vi.fn()}, workoutProgram: {findFirst: vi.fn()} },
}));

vi.mock("@/server/auth", () => ({ requireCurrentUser: mocks.currentUser }));
vi.mock("@/server/onboarding", () => ({ getOnboardingState: mocks.getOnboardingState }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => mocks.db }));
vi.mock("@/server/active-programme", () => ({getActiveProgramme: vi.fn().mockResolvedValue(null)}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import Home from "@/app/page";

describe("administrator home routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.appSettings.findUnique.mockResolvedValue(null);
    mocks.db.workoutSession.count.mockResolvedValue(0);
    mocks.db.workoutSession.findFirst.mockResolvedValue(null);
    mocks.db.workoutProgram.findFirst.mockResolvedValue(null);
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`redirect:${path}`);
    });
  });

  it("redirects an ADMIN from the root directly to programme requests", async () => {
    mocks.currentUser.mockResolvedValue({ id: "admin-1", email: "admin@example.com", role: "ADMIN" });

    await expect(Home()).rejects.toThrow("redirect:/admin/requests");

    expect(mocks.redirect).toHaveBeenCalledWith("/admin/requests");
    expect(mocks.getOnboardingState).not.toHaveBeenCalled();
  });

  it("keeps the existing onboarding redirect for a normal USER", async () => {
    mocks.currentUser.mockResolvedValue({ id: "user-1", email: "user@example.com", role: "USER" });
    mocks.getOnboardingState.mockResolvedValue({ mode: "CHOOSE_PATH" });

    await expect(Home()).rejects.toThrow("redirect:/onboarding");

    expect(mocks.getOnboardingState).toHaveBeenCalledWith(mocks.db, "user-1");
    expect(mocks.redirect).toHaveBeenCalledWith("/onboarding");
  });
  it("keeps a trainee with an archived programme on the home page", async () => {
    mocks.currentUser.mockResolvedValue({id:"user-1",email:"user@example.com",role:"USER"});
    mocks.getOnboardingState.mockResolvedValue({mode:"NEEDS_ONBOARDING"});
    mocks.db.workoutProgram.findFirst.mockResolvedValue({id:"archived-plan"});
    await expect(Home()).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
