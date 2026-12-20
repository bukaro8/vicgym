"use client";

import { Moon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { appearanceCookieName } from "@/lib/appearance";

const appearanceEvent = "vigrow:appearance-change";

function subscribe(onChange: () => void) {
  window.addEventListener(appearanceEvent, onChange);
  return () => window.removeEventListener(appearanceEvent, onChange);
}

function currentAppearance() {
  return document.documentElement.dataset.appearance === "light" ? "light" : "dark";
}

function setAppearance(value: "dark" | "light") {
  document.documentElement.setAttribute("data-appearance", value);
  document.cookie = `${appearanceCookieName}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  window.dispatchEvent(new Event(appearanceEvent));
}

export function AppearanceSetting() {
  const appearance = useSyncExternalStore(subscribe, currentAppearance, () => "dark");

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className="flex items-center gap-3 font-semibold">
        <Moon className="size-5" aria-hidden="true" />Appearance
      </h2>
      <div className="flex gap-1 rounded-xl border bg-muted p-1" role="group" aria-labelledby="appearance-heading">
        {(["dark", "light"] as const).map((value) => (
          <button key={value} type="button" aria-pressed={appearance === value} onClick={() => setAppearance(value)} className="min-h-10 rounded-lg px-3 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            {value === "dark" ? "Dark" : "Light"}
          </button>
        ))}
      </div>
    </section>
  );
}
