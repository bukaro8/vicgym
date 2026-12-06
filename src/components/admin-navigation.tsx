"use client";

import { BookOpen, ClipboardList, Users, LayoutList, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { LogoutButton } from "@/components/logout-button";
import { cn } from "@/lib/utils";

const adminItems = [
  { href: "/admin/programmes/ai", label: "AI Coaching", mobileLabel: "AI Coaching", icon: Sparkles },
  { href: "/admin/programmes", label: "Programmes", mobileLabel: "Plans", icon: LayoutList },
  { href: "/admin/library", label: "Exercise Library", mobileLabel: "Library", icon: BookOpen },
  { href: "/admin/requests", label: "Programme Requests", mobileLabel: "Requests", icon: ClipboardList },
  { href: "/admin/users", label: "Users", mobileLabel: "Users", icon: Users },
] as const;

function isActive(pathname: string, href: string) { return pathname === href || pathname.startsWith(`${href}/`); }

export function AdminNavigation({ variant }: { variant: "desktop" | "mobile" }) {
  const pathname = usePathname();
  const activeHref = adminItems.filter(item => isActive(pathname,item.href)).sort((a,b)=>b.href.length-a.href.length)[0]?.href;
  if (variant === "desktop") return <nav aria-label="Administrator navigation" className="hidden items-center gap-1 lg:flex">{adminItems.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={activeHref === href ? "page" : undefined} className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium", href === "/admin/programmes/ai" && "border border-primary/25 font-semibold text-primary", activeHref === href ? "bg-accent text-accent-foreground" : href === "/admin/programmes/ai" ? "text-primary hover:bg-primary/5" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{href === "/admin/programmes/ai" && <Icon className="size-4" aria-hidden="true"/>}{label}</Link>)}<LogoutButton variant="admin-desktop" label="Logout"/></nav>;
  return <nav aria-label="Administrator navigation" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"><div className="mx-auto grid max-w-lg grid-cols-6">{adminItems.map(({ href, mobileLabel, icon: Icon }) => <Link key={href} href={href} aria-current={activeHref === href ? "page" : undefined} className={cn("flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 text-center text-[0.6875rem] leading-tight font-medium", href === "/admin/programmes/ai" && "font-semibold text-primary", activeHref === href ? "bg-accent/60 text-primary" : href === "/admin/programmes/ai" ? "text-primary" : "text-muted-foreground")}><Icon className="size-5" aria-hidden="true"/>{mobileLabel}</Link>)}<LogoutButton variant="admin-mobile" label="Logout"/></div></nav>;
}
