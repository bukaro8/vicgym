import { CalendarDays, ChartNoAxesCombined, ChevronRight, Cloud, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { AppearanceSetting } from "@/components/appearance-setting";
import { LogoutButton } from "@/components/logout-button";
import { TimerAlertSettings } from "@/components/timer-alert-settings";
import { requireCurrentUser } from "@/server/auth";

export default async function MorePage() {
  const user = await requireCurrentUser();
  const links = [
    { href: "/programme", label: "My programme", icon: CalendarDays },
    { href: "/training", label: "Training preferences", icon: ChartNoAxesCombined },
    { href: "/more/offline", label: "Offline & synchronization", icon: Cloud },
    ...(user.role === "ADMIN" ? [{ href: "/admin/requests", label: "Programme requests", icon: ShieldCheck }] : []),
  ];

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">More</h1>
        <section className="mt-5 flex min-w-0 items-center gap-4 rounded-2xl border border-growth/35 bg-accent p-4" aria-label="Account">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-xl font-bold text-primary-foreground" aria-hidden="true">{user.email.charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
            <h2 className="font-bold">Your account</h2>
            <p className="break-all text-sm text-muted-foreground">{user.email}</p>
          </div>
        </section>

        <div className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card">
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 font-semibold hover:bg-muted focus-visible:outline-offset-[-3px]">
              <Icon className="size-5 shrink-0 text-growth" aria-hidden="true" />
              <span className="flex-1">{label}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
        <div className="mt-4"><AppearanceSetting /></div>
        <div className="mt-4"><TimerAlertSettings /></div>
        <div className="mt-4"><LogoutButton /></div>
      </main>
    </AppShell>
  );
}
