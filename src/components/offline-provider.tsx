"use client";

import { AlertTriangle, Check, CloudOff, RefreshCw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { configureOfflineOwner, getActiveOfflineWorkout, getOfflineOutbox } from "@/lib/offline-db";
import { syncOfflineMutations } from "@/lib/offline-sync";
import type { SyncState } from "@/lib/offline-types";

const labels: Record<SyncState, string> = { synced: "Synced", "saved-local": "Saved locally", syncing: "Syncing…", "needs-attention": "Needs attention", offline: "Offline" };

export function OfflineProvider({ children, userId }: Readonly<{ children: React.ReactNode; userId: string | null }>) {
  configureOfflineOwner(userId);
  const router = useRouter();
  const [state, setState] = useState<SyncState>("synced"); const [active, setActive] = useState(false); const [message, setMessage] = useState("");
  const inspect = useCallback(async () => { if (!userId) { setActive(false); return; } const [workout, outbox] = await Promise.all([getActiveOfflineWorkout(), getOfflineOutbox()]); setActive(Boolean(workout) || outbox.length > 0); if (!navigator.onLine) setState("offline"); else if (outbox.some((mutation) => mutation.lastError)) setState("needs-attention"); else if (outbox.length) setState("saved-local"); else setState("synced"); }, [userId]);
  const retry = useCallback(() => { void syncOfflineMutations().then((next) => { setState(next); void inspect(); }); }, [inspect]);
  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let delay = 5000;
    const status = (event: Event) => { const detail = (event as CustomEvent<{ state: SyncState; message?: string }>).detail; setState(detail.state); setMessage(detail.message ?? "");
      if (detail.state === "synced") { delay = 5000; router.refresh(); }
      if (detail.state === "saved-local") { clearTimeout(retryTimer); retryTimer = setTimeout(retry, delay); delay = Math.min(delay * 2, 60000); }
    };
    const changed = () => { void inspect(); clearTimeout(retryTimer); retryTimer = setTimeout(retry, 250); }; const online = () => retry(); const offline = () => setState("offline"); const focus = () => retry();
    const serviceWorkerMessage = (event: MessageEvent<{ type?: string }>) => { if (event.data?.type === "VICGYM_SYNC_REQUESTED") retry(); };
    window.addEventListener("vicgym:sync-status", status); window.addEventListener("vicgym:outbox-changed", changed); window.addEventListener("online", online); window.addEventListener("offline", offline); window.addEventListener("focus", focus); navigator.serviceWorker?.addEventListener("message", serviceWorkerMessage);
    const startup = window.setTimeout(() => { if (userId) void inspect().then(() => retry()).catch(() => undefined); }, 0);
    return () => { clearTimeout(retryTimer); window.clearTimeout(startup); window.removeEventListener("vicgym:sync-status", status); window.removeEventListener("vicgym:outbox-changed", changed); window.removeEventListener("online", online); window.removeEventListener("offline", offline); window.removeEventListener("focus", focus); navigator.serviceWorker?.removeEventListener("message", serviceWorkerMessage); };
  }, [inspect, retry, router, userId]);
  const Icon = state === "synced" ? Check : state === "offline" ? CloudOff : state === "needs-attention" ? AlertTriangle : state === "syncing" ? RefreshCw : Save;
  return <>{children}{active && <aside data-workout-sync-status className="fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex items-center gap-2 rounded-full border bg-card/95 px-3 py-2 text-xs font-semibold shadow-lg backdrop-blur lg:bottom-4" title={message || labels[state]}><Icon className={`size-3.5 text-primary ${state === "syncing" ? "animate-spin" : ""}`} /><span>{labels[state]}</span>{state === "needs-attention" && <button type="button" onClick={retry} className="ml-1 text-primary underline">Retry</button>}</aside>}</>;
}
