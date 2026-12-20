import { UserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SiteNavigation } from "@/components/site-navigation";
import { ViGrowBrand } from "@/components/vigrow-brand";

export function AppShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="member-shell flex min-h-dvh flex-col bg-background pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8">
      <header className="sticky top-0 z-30 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-8">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-5">
          <Link href="/" aria-label="ViGrow home" className="shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4">
            <ViGrowBrand />
          </Link>
          <SiteNavigation variant="desktop" />
          <Link href="/more" aria-label="Account and settings" className="grid size-11 shrink-0 place-items-center rounded-xl border bg-card hover:border-primary">
            <UserRound className="size-5" aria-hidden="true" />
          </Link>
        </div>
      </header>
      {children}
      <SiteNavigation variant="mobile" />
    </div>
  );
}
