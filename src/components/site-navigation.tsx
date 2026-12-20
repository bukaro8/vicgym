"use client";

import { BarChart3, Dumbbell, Ellipsis, Home, Layers } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "Home", icon: Home },
  { href: "/workouts", label: "Workouts", icon: Dumbbell },
  { href: "/exercises", label: "Exercises", icon: Layers },
  { href: "/progress", label: "Progress", icon: BarChart3 },
  { href: "/more", label: "More", icon: Ellipsis },
] as const;

export function SiteNavigation({ variant }: Readonly<{ variant: "desktop" | "mobile" }>) {
  const pathname = usePathname();
  const mobile = variant === "mobile";

  return (
    <nav aria-label="Primary navigation" className={mobile
      ? "fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      : "hidden lg:block"}>
      <div className={mobile ? "mx-auto grid max-w-md grid-cols-5" : "flex items-center gap-1"}>
        {items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(
              "flex items-center justify-center rounded-xl font-semibold transition-colors hover:bg-muted",
              mobile ? "min-h-16 flex-col gap-1 text-[0.6875rem]" : "min-h-11 gap-2 px-3 text-sm",
              active ? "text-primary" : "text-muted-foreground",
              active && !mobile && "bg-primary/10",
            )}>
              <Icon className={mobile ? "size-5" : "size-4"} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
