"use client";
import { useEffect, useRef, useState } from "react";
import type {
  CatalogueOperationInput,
  CataloguePlan,
} from "@/server/catalogue-management";
export async function catalogueCommand(body: unknown) {
  const r = await fetch("/api/admin/library/manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await r.json();
  if (!r.ok) throw new Error(value.error ?? "Catalogue operation failed");
  return value;
}
export function CatalogueOperationConfirmation({
  input,
  onClose,
  onComplete,
}: {
  input: CatalogueOperationInput;
  onClose: () => void;
  onComplete: (summary: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [operation, setOperation] = useState<{
      id: string;
      preview: CataloguePlan;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    catalogueCommand({ action: "preview", input })
      .then((value) => {
        if (active) setOperation(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [input]);
  async function apply() {
    if (!operation) return;
    setBusy(true);
    setError("");
    try {
      const result = await catalogueCommand({
        action: "apply",
        operationId: operation.id,
      });
      onComplete(result.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Confirm catalogue operation"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(42rem,95vw)] overflow-auto rounded-2xl border bg-background p-5 text-foreground"
    >
      <h2 className="text-xl font-semibold">
        Review {input.kind.toLowerCase()}
      </h2>
      {!operation && !error && (
        <p role="status">Checking selection and references…</p>
      )}
      {operation && (
        <>
          <p className="my-3 text-sm">{operation.preview.summary}</p>
          {operation.preview.details?.map((line) => (
            <p key={line} className="my-2 text-sm">
              {line}
            </p>
          ))}
          <p className="text-sm">
            {input.fields.length
              ? `Selected metadata: ${input.fields.join(", ")}`
              : ""}
          </p>
          <details className="my-3">
            <summary>
              {operation.preview.eligible.length} selected exercises
            </summary>
            <ul className="mt-2 list-inside list-disc text-sm">
              {operation.preview.eligible.map((e) => (
                <li key={e.id}>{e.name}</li>
              ))}
            </ul>
          </details>
          {!!operation.preview.blocked.length && (
            <div className="rounded-xl border p-3 text-sm">
              <h3 className="font-semibold">
                Protected — will remain unchanged
              </h3>
              {operation.preview.blocked.map((e) => (
                <p key={e.id}>
                  {e.name}: {e.reason}
                </p>
              ))}
            </div>
          )}
          <label className="my-4 flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={busy}
            />
            I have reviewed this operation
            {input.kind === "DELETE"
              ? " and understand removal is permanent"
              : ""}
            .
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="my-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="min-h-11 rounded-xl border px-4"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50"
          disabled={busy || !confirmed || !operation?.preview.eligible.length}
          onClick={() => void apply()}
        >
          {busy ? "Applying…" : "Confirm operation"}
        </button>
      </div>
    </dialog>
  );
}
