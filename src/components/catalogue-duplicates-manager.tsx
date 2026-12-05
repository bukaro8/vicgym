"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CatalogueEntry } from "@/server/catalogue-library";
import type { DuplicateCandidate } from "@/lib/catalogue-duplicates";
import {
  sameMeasurement,
  movementClassification,
} from "@/lib/catalogue-duplicates";
import type { CatalogueOperationInput } from "@/server/catalogue-management";
import {
  CatalogueOperationConfirmation,
  catalogueCommand,
} from "./catalogue-operation-confirmation";
import { ExerciseMediaViewer } from "./exercise-media-viewer";
import {
  getExercisePrimaryMedia,
  getExerciseVideoMedia,
} from "@/lib/exercise-media";
const control = "min-h-11 rounded-xl border bg-background px-3 py-2 text-sm";
const button = control + " font-semibold disabled:opacity-50";
const metadataLabels: Record<string, string> = {
  name: "Name", instructions: "Instructions", techniqueGuidance: "Technique guidance",
  defaults: "Repetition, duration and rest defaults", muscles: "Muscles", equipment: "Equipment",
  image: "Illustration", video: "Video", techniqueUrl: "Tutorial link",
  movementPattern: "Movement pattern", variationTags: "Variation tags",
};
export function CatalogueDuplicatesManager({
  exercises,
  candidates,
  dismissals,
}: {
  exercises: CatalogueEntry[];
  candidates: DuplicateCandidate[];
  dismissals: Array<{ pairKey: string; fingerprint: string; reason: string }>;
}) {
  const router = useRouter();
  const [confidence, setConfidence] = useState("all"),
    [showDismissed, setShowDismissed] = useState(false),
    [page, setPage] = useState(1),
    [query, setQuery] = useState("");
  const [operation, setOperation] = useState<CatalogueOperationInput | null>(
      null,
    ),
    [notice, setNotice] = useState("");
  const lookup = new Map(exercises.map((e) => [e.id, e]));
  const dismissed = (c: DuplicateCandidate) =>
    dismissals.find(
      (d) => d.pairKey === c.pairKey && d.fingerprint === c.fingerprint,
    );
  const visible = candidates.filter(
    (c) =>
      (confidence === "all" || c.confidence === confidence) &&
      (showDismissed ? !!dismissed(c) : !dismissed(c)) &&
      (!query ||
        [lookup.get(c.leftId)?.name, lookup.get(c.rightId)?.name]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const pages = Math.max(1, Math.ceil(visible.length / 25)),
    current = Math.min(page, pages);
  return (
    <div className="space-y-4">
      <Link className="text-sm underline" href="/admin/library">
        Back to exercise library
      </Link>
      <h1 className="text-2xl font-semibold">Potential duplicates</h1>
      <p className="text-sm text-muted-foreground">
        Suggestions support review; shared media alone does not establish an
        equivalent exercise. Nothing is merged automatically. Existing
        programmes and workouts retain their original identities and revision
        pins.
      </p>
      <p className="text-sm">
        {["HIGH", "MEDIUM", "LOW"]
          .map(
            (level) =>
              `${candidates.filter((c) => c.confidence === level && !dismissed(c)).length} ${level.toLowerCase()}`,
          )
          .join(" · ")}{" "}
        confidence pairs
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Search duplicate candidates"
          placeholder="Search candidates"
          className={control}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Duplicate confidence"
          className={control}
          value={confidence}
          onChange={(e) => {
            setConfidence(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All confidence levels</option>
          {["HIGH", "MEDIUM", "LOW"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showDismissed}
            onChange={(e) => {
              setShowDismissed(e.target.checked);
              setPage(1);
            }}
          />
          Show dismissed suggestions
        </label>
      </div>
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {notice}
        </p>
      )}
      {visible.slice((current - 1) * 25, current * 25).map((c) => (
        <DuplicatePair
          key={c.pairKey + ":" + c.fingerprint}
          candidate={c}
          left={lookup.get(c.leftId)!}
          right={lookup.get(c.rightId)!}
          dismissal={dismissed(c)}
          onMerge={setOperation}
          onNotice={(text) => {
            setNotice(text);
            router.refresh();
          }}
        />
      ))}
      {!visible.length && (
        <p className="rounded-xl border p-5 text-sm">
          No matching suggestions.
        </p>
      )}
      <nav
        aria-label="Duplicate pagination"
        className="flex items-center justify-between"
      >
        <button
          className={button}
          disabled={current === 1}
          onClick={() => setPage(current - 1)}
        >
          Previous
        </button>
        <span className="text-sm">
          {visible.length} pairs · Page {current} of {pages}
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
          onComplete={(text) => {
            setOperation(null);
            setNotice(text);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
function DuplicatePair({
  candidate,
  left,
  right,
  dismissal,
  onMerge,
  onNotice,
}: {
  candidate: DuplicateCandidate;
  left: CatalogueEntry;
  right: CatalogueEntry;
  dismissal?: { reason: string };
  onMerge: (value: CatalogueOperationInput) => void;
  onNotice: (text: string) => void;
}) {
  const [preferred, setPreferred] = useState(left.active ? left.id : right.id),
    [donor, setDonor] = useState(right.id),
    [fields, setFields] = useState<string[]>([]),
    [aliases, setAliases] = useState([
      ...new Set([
        left.name,
        right.name,
        ...(left.aliases ?? []),
        ...(right.aliases ?? []),
      ]),
    ]),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function dismiss() {
    setBusy(true);
    setError("");
    try {
      await catalogueCommand(
        dismissal
          ? { action: "restore-suggestion", pairKey: candidate.pairKey }
          : { action: "dismiss", pairKey: candidate.pairKey, reason },
      );
      onNotice(
        dismissal
          ? "Suggestion restored."
          : "Suggestion dismissed for these exercise versions.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  const compatible = sameMeasurement(left, right);
  const [expanded, setExpanded] = useState(false);
  const manual = candidate.reasons.includes(
    "Administrator selected this pair for comparison",
  );
  return (
    <article className="space-y-3 rounded-2xl border p-4">
      <h2 className="font-semibold">
        {candidate.confidence} confidence · {left.name} / {right.name}
      </h2>
      <ul className="list-inside list-disc text-sm text-muted-foreground">
        {candidate.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary className="cursor-pointer py-2 text-sm font-semibold">
          Compare and choose a resolution
        </summary>
        {expanded && (
          <>
            <div className="grid gap-4 py-3 md:grid-cols-2">
              {[left, right].map((e) => (
                <div key={e.id} className="space-y-2 rounded-xl border p-3">
                  <h3 className="font-semibold">{e.name}</h3>
                  <p className="break-all text-xs">
                    {e.slug} · {e.active ? "Active" : "Archived"}
                  </p>
                  <ExerciseMediaViewer
                    image={getExercisePrimaryMedia(e)}
                    videoPath={getExerciseVideoMedia(e)?.storagePath}
                    preferenceControl={false}
                  />
                  <p className="text-sm">
                    Primary:{" "}
                    {e.muscles
                      .filter((m) => m.role === "PRIMARY")
                      .map((m) => m.muscle.name)
                      .join(", ")}
                  </p>
                  <p className="text-sm">
                    Secondary:{" "}
                    {e.muscles
                      .filter((m) => m.role === "SECONDARY")
                      .map((m) => m.muscle.name)
                      .join(", ") || "None"}
                  </p>
                  <p className="text-sm">
                    Equipment: {e.equipmentNames.join(", ") || "None"}
                  </p>
                  <p className="text-sm">
                    {e.measurementType ?? "REPETITIONS"} · {e.loadTrackingType}{" "}
                    · {e.loadEntryMode} · {e.repMode} · volume ×
                    {e.loadMultiplier}
                  </p>
                  <p className="text-sm">
                    {e.measurementType === "DURATION"
                      ? `${e.defaultDurationSeconds}s`
                      : `${e.defaultTargetReps} reps`}{" "}
                    · {e.defaultRestSeconds}s rest
                  </p>
                  <p className="text-sm">
                    Movement:{" "}
                    {movementClassification(e).pattern || "Unclassified"} ·{" "}
                    {movementClassification(e).tags.join(", ") ||
                      "No variation tags"}
                  </p>
                  <p className="text-sm">
                    {e.usage.programmes} programme slots · {e.usage.workouts}{" "}
                    performed exercises
                  </p>
                  <p className="text-sm whitespace-pre-wrap">
                    {e.instructions || "No instructions"}
                  </p>
                  <p className="text-sm whitespace-pre-wrap">
                    {e.techniqueGuidance || "No technique guidance"}
                  </p>
                  <p className="text-xs">
                    Alternative names: {e.aliases?.join(", ") || "None"}
                  </p>
                </div>
              ))}
            </div>
            {!dismissal && (
              <div className="space-y-3 rounded-xl bg-muted/30 p-3">
                <label className="block text-sm">
                  Preferred identity
                  <select
                    className={control + " block w-full"}
                    value={preferred}
                    onChange={(e) => setPreferred(e.target.value)}
                  >
                    {[left, right].map((e) => (
                      <option key={e.id} value={e.id} disabled={!e.active}>
                        {e.name}
                        {!e.active
                          ? " (reactivate before using as preferred)"
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend className="text-sm font-semibold">
                    Retain alternative names
                  </legend>
                  {[
                    ...new Set([
                      left.name,
                      right.name,
                      ...(left.aliases ?? []),
                      ...(right.aliases ?? []),
                    ]),
                  ].map((a) => (
                    <label
                      key={a}
                      className="flex min-h-9 items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={aliases.includes(a)}
                        onChange={(e) =>
                          setAliases((old) =>
                            e.target.checked
                              ? [...old, a]
                              : old.filter((v) => v !== a),
                          )
                        }
                      />
                      {a}
                    </label>
                  ))}
                </fieldset>
                <label className="block text-sm">
                  Optional metadata donor
                  <select
                    className={control + " block w-full"}
                    value={donor}
                    onChange={(e) => setDonor(e.target.value)}
                  >
                    {[left, right].map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend className="text-sm">
                    Copy only selected fields; other preferred metadata stays
                    intact
                  </legend>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      "name",
                      "instructions",
                      "techniqueGuidance",
                      "defaults",
                      "muscles",
                      "equipment",
                      "image",
                      "video",
                      "techniqueUrl",
                      "movementPattern",
                      "variationTags",
                    ].map((f) => (
                      <label
                        key={f}
                        className="flex min-h-9 items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={fields.includes(f)}
                          onChange={(e) =>
                            setFields((old) =>
                              e.target.checked
                                ? [...old, f]
                                : old.filter((v) => v !== f),
                            )
                          }
                        />
                        {metadataLabels[f]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {!compatible && (
                  <p className="text-sm text-destructive">
                    Merge blocked: measurement conventions differ. Keep separate
                    identities; no load conversion is performed.
                  </p>
                )}
                <button
                  className={button}
                  disabled={
                    !compatible ||
                    ![left, right].some((e) => e.id === preferred && e.active)
                  }
                  onClick={() =>
                    onMerge({
                      kind: "MERGE",
                      ids: [left.id, right.id],
                      preferredId: preferred,
                      metadataFromId: donor,
                      fields: fields as CatalogueOperationInput["fields"],
                      aliases,
                    })
                  }
                >
                  Preview merge
                </button>
              </div>
            )}
            {!manual &&
              (dismissal ? (
                <p className="text-sm">Dismissed: {dismissal.reason}</p>
              ) : (
                <label className="mt-3 block text-sm">
                  Reason this suggestion is incorrect
                  <input
                    className={control + " block w-full"}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Different variation, equipment or purpose"
                    maxLength={500}
                  />
                </label>
              ))}
            {!manual && (
              <button
                className={button + " mt-2"}
                disabled={busy || (!dismissal && !reason.trim())}
                onClick={() => void dismiss()}
              >
                {dismissal ? "Restore suggestion" : "Dismiss suggestion"}
              </button>
            )}
          </>
        )}
      </details>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
