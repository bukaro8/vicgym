"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
export async function programmeCommand(body: unknown) {
  const response = await fetch("/api/admin/programmes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Programme request failed");
  return data;
}
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
export type ManagedProgramme = {
  id: string;
  name: string;
  status: string;
  email: string;
  traineeActive: boolean;
  activeVersionId: string | null;
  latestVersionId: string | null;
  version: number;
  updatedAt: string;
};
export function ProgrammeManager({
  programmes,
  drafts,
}: {
  programmes: ManagedProgramme[];
  drafts: Array<{
    id: string;
    name: string;
    email: string;
    revision: number;
    updatedAt: string;
  }>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("current"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<{
    kind: "archive" | "activate" | "archive-draft";
    id: string;
    name: string;
    versionId?: string;
    updatedAt?: string;
    revision?: number;
  } | null>(null);
  async function create(body: unknown) {
    setBusy(true);
    setError("");
    try {
      const d = await programmeCommand(body);
      router.push(`/admin/programmes/${d.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!confirmation) return;
    setBusy(true);
    setError("");
    try {
      const c = confirmation;
      await programmeCommand(
        c.kind === "archive"
          ? {
              action: "archive-programme",
              id: c.id,
              updatedAt: c.updatedAt,
              confirmation: "ARCHIVE_PROGRAMME",
            }
          : c.kind === "activate"
            ? {
                action: "activate",
                id: c.id,
                versionId: c.versionId,
                confirmation: "ACTIVATE_PROGRAMME",
              }
            : {
                action: "archive-draft",
                id: c.id,
                revision: c.revision,
                confirmation: "ARCHIVE_DRAFT",
              },
      );
      setConfirmation(null);
      setNotice(
        c.kind === "activate"
          ? "Programme assigned and activated for future workouts."
          : "Archived. Existing workouts remain available.",
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-primary">Training design</p>
          <h1 className="mt-1 text-3xl font-semibold">Programmes</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Build a reusable draft, assign a trainee and publish an immutable
            version.
          </p>
        </div>
        <button
          className={button + " bg-primary text-primary-foreground"}
          disabled={busy}
          onClick={() => void create({ action: "create" })}
        >
          Create programme
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border p-3 text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-primary">
          {notice}
        </p>
      )}
      <section>
        <h2 className="text-xl font-semibold">Your drafts</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {drafts.map((d) => (
            <article key={d.id} className="rounded-2xl border bg-card p-4">
              <h3 className="font-semibold">{d.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {d.email} · Saved{" "}
                {new Date(d.updatedAt).toLocaleDateString("en-GB")}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className={button} href={`/admin/programmes/${d.id}`}>
                  Open draft
                </Link>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() =>
                    void create({ action: "create", sourceDraftId: d.id })
                  }
                >
                  Duplicate
                </button>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() =>
                    setConfirmation({
                      kind: "archive-draft",
                      id: d.id,
                      name: d.name,
                      revision: d.revision,
                    })
                  }
                >
                  Archive draft
                </button>
              </div>
            </article>
          ))}
        </div>
        {!drafts.length && (
          <p className="mt-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            No unpublished drafts. Create a programme or edit a published plan
            below.
          </p>
        )}
      </section>
      <section>
        <h2 className="text-xl font-semibold">Published programmes</h2>
        <div className="my-3 flex flex-wrap gap-2">
          <input
            aria-label="Search programmes"
            placeholder="Programme or trainee email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={button + " font-normal"}
          />
          <select
            aria-label="Programme status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={button}
          >
            <option value="current">Current programmes</option>
            <option value="all">All programmes</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <div className="space-y-3">
          {programmes
            .filter(
              (p) =>
                (!query ||
                  `${p.name} ${p.email}`
                    .toLowerCase()
                    .includes(query.toLowerCase())) &&
                (status === "all" ||
                  (status === "archived"
                    ? p.status === "ARCHIVED"
                    : p.status !== "ARCHIVED")),
            )
            .map((p) => (
              <article
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4"
              >
                <div>
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {p.email} · {p.status} · Latest version {p.version}
                    {p.activeVersionId &&
                    p.activeVersionId !== p.latestVersionId
                      ? " · Earlier version active"
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={button}
                    disabled={busy || !p.traineeActive}
                    onClick={() =>
                      void create({ action: "create", programId: p.id })
                    }
                  >
                    Edit draft
                  </button>
                  <button
                    className={button}
                    disabled={busy || !p.traineeActive}
                    onClick={() =>
                      void create({
                        action: "create",
                        programId: p.id,
                        duplicate: true,
                      })
                    }
                  >
                    Duplicate
                  </button>
                  {p.latestVersionId &&
                    (p.status !== "ACTIVE" ||
                      p.activeVersionId !== p.latestVersionId) && (
                      <button
                        className={button}
                        disabled={busy || !p.traineeActive}
                        onClick={() =>
                          setConfirmation({
                            kind: "activate",
                            id: p.id,
                            name: p.name,
                            versionId: p.latestVersionId!,
                          })
                        }
                      >
                        Activate for trainee
                      </button>
                    )}
                  {p.status !== "ARCHIVED" && (
                    <button
                      className={button}
                      disabled={busy || !p.traineeActive}
                      onClick={() =>
                        setConfirmation({
                          kind: "archive",
                          id: p.id,
                          name: p.name,
                          updatedAt: p.updatedAt,
                        })
                      }
                    >
                      Archive
                    </button>
                  )}
                </div>
              </article>
            ))}
        </div>
      </section>
      {confirmation && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Confirm programme operation"
            className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-5"
          >
            <h2 className="text-lg font-semibold">
              {confirmation.kind === "activate"
                ? "Activate programme?"
                : "Archive programme?"}
            </h2>
            <p className="text-sm">
              {confirmation.name}.{" "}
              {confirmation.kind === "activate"
                ? "This replaces the trainee's active programme for future workouts. Their current workout keeps its original version."
                : "It will be hidden from future selection. Historical and in-progress workouts remain unchanged."}
            </p>
            <div className="flex gap-2">
              <button
                className={button}
                disabled={busy}
                onClick={() => setConfirmation(null)}
              >
                Cancel
              </button>
              <button
                className={button + " bg-primary text-primary-foreground"}
                disabled={busy}
                onClick={() => void apply()}
              >
                {busy ? "Applying…" : "Confirm"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
