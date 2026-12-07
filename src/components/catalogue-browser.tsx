"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  parseCataloguePreferences,
  type CataloguePreferences,
  defaultCataloguePreferences,
} from "@/lib/catalogue-preferences";
import {
  hasExerciseIllustration,
  getExerciseVideoMedia,
} from "@/lib/exercise-media";
import type { LibraryExercise } from "./exercise-library-manager";
import type { CatalogueEntry } from "@/server/catalogue-library";
import type { CatalogueOperationInput } from "@/server/catalogue-management";
import { ExerciseThumbnail } from "./exercise-thumbnail";
import { getExercisePrimaryMedia } from "@/lib/exercise-media";
import { CatalogueOperationConfirmation } from "./catalogue-operation-confirmation";
const control = "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm";
const button = control + " font-semibold disabled:opacity-50";
function usePreferences(ownerId?: string) {
  const key = ownerId ? `vicgym:library:v1:${ownerId}` : null;
  const [fallback, setFallback] = useState("");
  const subscribe = useCallback((fn: () => void) => {
    window.addEventListener("storage", fn);
    window.addEventListener("vicgym-library-preferences", fn);
    return () => {
      window.removeEventListener("storage", fn);
      window.removeEventListener("vicgym-library-preferences", fn);
    };
  }, []);
  const snapshot = useCallback(() => {
    try {
      return key ? (window.localStorage.getItem(key) ?? fallback) : fallback;
    } catch {
      return fallback;
    }
  }, [key, fallback]);
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  const preferences = parseCataloguePreferences(raw);
  function update(patch: Partial<CataloguePreferences>) {
    const next = JSON.stringify({ ...preferences, ...patch });
    setFallback(next);
    try {
      if (key) window.localStorage.setItem(key, next);
    } catch {
      /* Preferences remain available for this tab. */
    }
    window.dispatchEvent(new Event("vicgym-library-preferences"));
  }
  return [preferences, update] as const;
}
export function CatalogueBrowser({
  exercises,
  muscles,
  equipment,
  ownerId,
  busy,
  onEdit,
}: {
  exercises: LibraryExercise[];
  muscles: Array<{ id: string; name: string; groupName: string | null }>;
  equipment: Array<{ id: string; name: string }>;
  ownerId?: string;
  busy: boolean;
  onEdit: (
    exercise: LibraryExercise,
    duplicate?: boolean,
    active?: boolean,
  ) => void;
}) {
  const router = useRouter();
  const [prefs, setPrefs] = usePreferences(ownerId);
  const [page, setPage] = useState(1),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [operation, setOperation] = useState<CatalogueOperationInput | null>(null),
    [notice, setNotice] = useState("");
  const rows = exercises as CatalogueEntry[];
  function filter(patch: Partial<CataloguePreferences>) {
    setPrefs(patch);
    setPage(1);
    setSelected(new Set());
  }
  const filtered = rows
    .filter((e) => {
      const image = hasExerciseIllustration(e),
        video = !!getExerciseVideoMedia(e);
      return (
        !e.deletedAt &&
        (!prefs.query ||
          [e.name, e.slug, ...(e.aliases ?? [])].join(" ").toLowerCase().includes(prefs.query.toLowerCase())) &&
        (!prefs.muscle ||
          e.muscles.some(
            (m) =>
              m.muscleId === prefs.muscle ||
              m.muscle.groupName === prefs.muscle,
          )) &&
        (!prefs.equipment ||
          e.requiredEquipment.some((r) => r.equipmentId === prefs.equipment)) &&
        (!prefs.source ||
          (prefs.source === "vicgym"
            ? !e.sources?.length
            : e.sources?.includes(prefs.source))) &&
        (prefs.status === "all" || prefs.status === "merged"
          ? prefs.status === "all" || !!e.mergedIntoId
          : prefs.status === "active"
            ? e.active
            : !e.active) &&
        (!prefs.media ||
          (prefs.media === "image" && !image) ||
          (prefs.media === "video" && !video) ||
          (prefs.media === "has-image" && image) ||
          (prefs.media === "has-video" && video) ||
          (prefs.media === "both" && image && video) ||
          (prefs.media === "neither" && !image && !video))
      );
    })
    .sort((a, b) =>
      prefs.sort === "updated"
        ? String(b.updatedAt).localeCompare(String(a.updatedAt))
        : prefs.sort === "status"
          ? Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)
          : (prefs.sort === "name-desc" ? -1 : 1) *
            a.name.localeCompare(b.name),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / prefs.size)),
    current = Math.min(page, pages),
    visible = filtered.slice((current - 1) * prefs.size, current * prefs.size);
  function select(ids: string[], checked: boolean) {
    setSelected((old) => {
      const next = new Set(old);
      for (const id of ids)
        if (checked) next.add(id);
        else next.delete(id);
      return next;
    });
  }
  function bulk(kind: "ARCHIVE" | "REACTIVATE" | "DELETE") {
    setOperation({ kind, ids: [...selected], fields: [] });
  }
  return (
    <section className="mt-5 space-y-3" aria-label="Catalogue browser">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/library/duplicates" className={button}>
          Review potential duplicates
        </Link>
        <button
          className={button}
          onClick={() => filter(defaultCataloguePreferences)}
        >
          Reset filters
        </button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input
          aria-label="Search exercises"
          className={control}
          value={prefs.query}
          onChange={(e) => filter({ query: e.target.value })}
          placeholder="Name, alternative name or slug"
        />
        <select
          aria-label="Filter by muscle"
          className={control}
          value={prefs.muscle}
          onChange={(e) => filter({ muscle: e.target.value })}
        >
          <option value="">All muscles</option>
          {[...new Set(muscles.map((m) => m.groupName).filter(Boolean))].map(
            (name) => (
              <option key={name!}>{name}</option>
            ),
          )}
          {muscles.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by equipment"
          className={control}
          value={prefs.equipment}
          onChange={(e) => filter({ equipment: e.target.value })}
        >
          <option value="">All equipment</option>
          {equipment.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by source"
          className={control}
          value={prefs.source}
          onChange={(e) => filter({ source: e.target.value })}
        >
          <option value="">All sources</option>
          <option value="vicgym">VicGym / manual</option>
          {[...new Set(rows.flatMap((e) => e.sources ?? []))]
            .sort()
            .map((s) => (
              <option key={s}>{s}</option>
            ))}
        </select>
        <select
          aria-label="Filter by status"
          className={control}
          value={prefs.status}
          onChange={(e) =>
            filter({ status: e.target.value as CataloguePreferences["status"] })
          }
        >
          {["all", "active", "archived", "merged"].map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All statuses" : s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter missing media"
          className={control}
          value={prefs.media}
          onChange={(e) =>
            filter({ media: e.target.value as CataloguePreferences["media"] })
          }
        >
          <option value="">All media</option>
          <option value="image">Missing illustration</option>
          <option value="video">Missing video</option>
          <option value="has-image">Illustration available</option>
          <option value="has-video">Video available</option>
          <option value="both">Both available</option>
          <option value="neither">Both missing</option>
        </select>
        <select
          aria-label="Sort exercises"
          className={control}
          value={prefs.sort}
          onChange={(e) =>
            filter({ sort: e.target.value as CataloguePreferences["sort"] })
          }
        >
          <option value="name">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="updated">Recently updated</option>
          <option value="status">Active first</option>
        </select>
        <select
          aria-label="Exercises per page"
          className={control}
          value={prefs.size}
          onChange={(e) =>
            filter({ size: Number(e.target.value) as 25 | 50 | 100 })
          }
        >
          {[25, 50, 100].map((n) => (
            <option key={n} value={n}>
              {n} per page
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>
          {filtered.length} exercises · {selected.size} selected
        </span>
        <button
          className={button}
          disabled={busy || !filtered.length}
          onClick={() =>
            select(
              filtered.map((e) => e.id),
              true,
            )
          }
        >
          Select all {filtered.length} matching
        </button>
        <button
          className={button}
          disabled={!selected.size}
          onClick={() => setSelected(new Set())}
        >
          Clear selection
        </button>
      </div>
      {selected.size > 0 && (
        <div className="flex flex-wrap gap-2 rounded-xl border p-2">
          <button
            className={button}
            disabled={busy}
            onClick={() => bulk("ARCHIVE")}
          >
            Archive selected
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() => bulk("REACTIVATE")}
          >
            Reactivate selected
          </button>
          <button
            className={button + " text-destructive"}
            disabled={busy}
            onClick={() => bulk("DELETE")}
          >
            Permanently delete selected
          </button>
          {selected.size === 2 && (
            <Link
              className={button}
              href={`/admin/library/duplicates?${new URLSearchParams({ ids: [...selected].join(",") })}`}
            >
              Compare / merge selected
            </Link>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {notice}
        </p>
      )}
      <div className="overflow-hidden rounded-xl border">
        <label className="flex min-h-11 items-center gap-2 border-b bg-muted/30 px-3 text-sm">
          <input
            type="checkbox"
            aria-label="Select this page"
            checked={
              !!visible.length && visible.every((e) => selected.has(e.id))
            }
            onChange={(e) =>
              select(
                visible.map((r) => r.id),
                e.target.checked,
              )
            }
          />
          Select this page
        </label>
        {visible.map((e) => (
          <article
            key={e.id}
            className="flex flex-wrap items-center gap-3 border-b px-3 py-2 last:border-b-0"
          >
            <input
              type="checkbox"
              aria-label={`Select ${e.name}`}
              checked={selected.has(e.id)}
              onChange={(event) => select([e.id], event.target.checked)}
            />
            <ExerciseThumbnail path={getExercisePrimaryMedia(e)?.storagePath} name={e.name} className="size-12" />
            <div className="min-w-40 flex-1">
              <h2 className="text-sm font-semibold">{e.name}</h2>
              <p className="text-xs text-muted-foreground">
                {e.mergedIntoId ? "Merged" : e.active ? "Active" : "Archived"} ·{" "}
                {e.sources?.join(", ") || "VicGym"} ·{" "}
                {e.muscles
                  .filter((m) => m.role === "PRIMARY")
                  .map((m) => m.muscle.name)
                  .join(", ")}
              </p>
              <p className="text-xs text-muted-foreground">
                {hasExerciseIllustration(e)
                  ? "Illustration available"
                  : "Illustration missing"}{" "}
                ·{" "}
                {getExerciseVideoMedia(e) ? "Video available" : "Video missing"}
              </p>
            </div>
            <div className="flex gap-1">
              <button
                className={button}
                disabled={busy || !!e.mergedIntoId}
                onClick={() => onEdit(e)}
              >
                Edit
              </button>
              <button
                className={button}
                disabled={busy || !!e.mergedIntoId}
                onClick={() => onEdit(e, true)}
              >
                Duplicate
              </button>
              <button
                className={button}
                disabled={busy || !!e.mergedIntoId}
                onClick={() => onEdit(e, false, !e.active)}
              >
                {e.active ? "Archive" : "Reactivate"}
              </button>
            </div>
          </article>
        ))}
        {!visible.length && (
          <p className="p-5 text-sm">No matching exercises.</p>
        )}
      </div>
      <nav
        aria-label="Catalogue pagination"
        className="flex items-center justify-between gap-2"
      >
        <button
          className={button}
          disabled={current === 1}
          onClick={() => setPage(current - 1)}
        >
          Previous
        </button>
        <span className="text-sm">
          Page {current} of {pages}
        </span>
        <button
          className={button}
          disabled={current === pages}
          onClick={() => setPage(current + 1)}
        >
          Next
        </button>
      </nav>
      {operation && (
        <CatalogueOperationConfirmation
          input={operation}
          onClose={() => setOperation(null)}
          onComplete={(summary) => {
            setOperation(null);
            setSelected(new Set());
            setNotice(summary);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
