import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminShell, BackToRequestsLink } from "@/components/admin-shell";
import { AppShell } from "@/components/app-shell";

const navigation = vi.hoisted(() => ({ pathname: "/admin/requests" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));

describe("administrator navigation", () => {
  it("replaces normal navigation on admin routes and indicates the active section", () => {
    navigation.pathname = "/admin/requests/request-1";
    render(<AdminShell><main>Request detail</main></AdminShell>);
    expect(screen.getAllByRole("navigation", { name: "Administrator navigation" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Programme Requests" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Workouts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Exercises" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Progress" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Logout" })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Return to VicGym" })).not.toBeInTheDocument();
  });

  it("indicates the Users route and exposes the compact mobile destination", () => {
    navigation.pathname = "/admin/users";
    render(<AdminShell><main>Users directory</main></AdminShell>);
    expect(screen.getAllByRole("link", { name: "Users" })).toHaveLength(2);
    for (const link of screen.getAllByRole("link", { name: "Users" })) expect(link).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "VicGym" })).not.toBeInTheDocument();
  });

  it("keeps the normal VicGym navigation outside admin routes", () => {
    navigation.pathname = "/workouts";
    render(<AppShell><main>Normal app</main></AppShell>);
    expect(screen.getAllByRole("link", { name: "Workouts" })).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Programme Requests" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Administrator navigation" })).not.toBeInTheDocument();
  });

  it("links request details directly back to the request list", () => {
    render(<BackToRequestsLink/>);
    expect(screen.getByRole("link", { name: "Back to requests" })).toHaveAttribute("href", "/admin/requests");
  });
});

it("exposes AI Coaching on desktop and mobile without activating the parent Programmes link",()=>{
 navigation.pathname="/admin/programmes/ai";
 render(<AdminShell><main>AI workflow</main></AdminShell>);
 const links=screen.getAllByRole("link",{name:"AI Coaching"});expect(links).toHaveLength(2);
 for(const link of links){expect(link).toHaveAttribute("href","/admin/programmes/ai");expect(link).toHaveAttribute("aria-current","page");}
 for(const label of ["Programmes","Plans"])expect(screen.getByRole("link",{name:label})).not.toHaveAttribute("aria-current");
});
it("retains programme draft highlighting outside the AI workflow",()=>{
 navigation.pathname="/admin/programmes/draft-one";render(<AdminShell><main>Draft</main></AdminShell>);
 expect(screen.getByRole("link",{name:"Programmes"})).toHaveAttribute("aria-current","page");for(const link of screen.getAllByRole("link",{name:"AI Coaching"}))expect(link).not.toHaveAttribute("aria-current");
});
