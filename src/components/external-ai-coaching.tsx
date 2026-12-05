"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MAX_AI_JSON_BYTES } from "@/lib/ai-programme";
const control =
  "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border bg-background px-4 py-2 text-sm font-semibold disabled:opacity-50";
export function ExternalAiCoaching({
  trainees, initialTraineeId="", initialMode="create",
}: {
  initialTraineeId?:string; initialMode?:"create"|"review";
  trainees: Array<{ id: string; email: string }>;
}) {
  const router = useRouter(),
    generation = useRef(0);
  const [traineeId, setTraineeId] = useState(initialTraineeId),
    [context, setContext] = useState<{
      context: unknown;
      prompt: string;
      baseVersionId?:string|null;
      readiness?:{readyForGeneration:boolean;requiredMissing:string[];otherMissing:string[]};
    } | null>(null),
    [json, setJson] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [mode,setMode]=useState<"create"|"review">(initialMode);
  const [preview, setPreview] = useState<{
    name: string;
    exerciseCount: number;
    days: Array<{ name: string; exercises: number }>;
  } | null>(null);
  function select(id: string) {
    generation.current++;
    setTraineeId(id);
    setContext(null);
    setJson("");
    setPreview(null);
    setError("");
    setNotice("");
  }
  async function exportContext() {
    setBusy(true);
    setError("");
    const version = generation.current;
    try {
      const r = await fetch(
        `/api/admin/ai-coaching?${new URLSearchParams({ traineeId,mode })}`,
        { cache: "no-store" },
      );
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      if (version === generation.current) setContext(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }
  async function submit(action: "validate" | "import") {
    setBusy(true);
    setError("");
    try {
      if (new TextEncoder().encode(json).byteLength > MAX_AI_JSON_BYTES)
        throw new Error("Programme JSON exceeds the 1 MB limit.");
      const r = await fetch("/api/admin/ai-coaching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, traineeId, json,mode,baseVersionId:context?.baseVersionId??null }),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      if (action === "import")
        router.push(`/admin/programmes/${result.draftId}`);
      else setPreview(result);
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  async function file(file?: File) {
    if (!file) return;
    setPreview(null);
    setError("");
    if (file.size > MAX_AI_JSON_BYTES) {
      setError("Select a JSON file smaller than 1 MB.");
      return;
    }
    const version = generation.current;
    try {
      const text = await file.text();
      if (version === generation.current) setJson(text);
    } catch {
      setError("The selected file could not be read. Paste its JSON instead.");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(context!.prompt);
      setNotice("Prompt copied. Paste it into your chosen AI service.");
    } catch {
      setError(
        "Clipboard access is unavailable. Select and copy the prompt below.",
      );
    }
  }
  function download() {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(context!.context, null, 2)], {
          type: "application/json",
        }),
      ),
      link = document.createElement("a");
    link.href = url;
    link.download = "vicgym-training-context.json";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="space-y-5">
      <Link
        className="text-sm font-semibold text-primary"
        href="/admin/programmes"
      >
        ← Programmes
      </Link>
      <div>
        <p className="text-sm font-semibold text-primary">
          Administrator coaching
        </p>
        <h1 className="mt-1 text-3xl font-semibold">
          External AI programme workflow
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Export trainee context, request a proposal in ChatGPT or another AI
          service, then import an editable draft. Ready-made programmes and
          current assignments remain unchanged until you explicitly publish and
          activate a reviewed plan.
        </p>
      </div>
      <label className="block text-sm font-medium">
        Trainee
        <select
          aria-label="Coaching trainee"
          className={control + " mt-2"}
          disabled={busy}
          value={traineeId}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Select a trainee</option>
          {trainees.map((t) => (
            <option key={t.id} value={t.id}>
              {t.email}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">Coaching workflow<select aria-label="Coaching workflow" className={control+" mt-2"} disabled={busy} value={mode} onChange={e=>{setMode(e.target.value as "create"|"review");select(traineeId);}}><option value="create">Create a personalised programme</option><option value="review">Review and optimise the existing programme</option></select></label>
      {traineeId&&<Link className="inline-flex min-h-11 items-center text-sm font-semibold text-primary" href={`/admin/users/${traineeId}?tab=profile`}>Manage coaching profile →</Link>}
      {error && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-xl border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-sm text-primary">
          {notice}
        </p>
      )}
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-xl font-semibold">1. Export coaching context</h2>
        <p className="text-sm text-muted-foreground">
          Includes training preferences, reported limitations, the current plan,
          recent completed performance and eligible catalogue definitions.
          Account identifiers and email addresses are omitted from structured
          exports. Review free-text notes before sharing them externally. VicGym
          does not contact an AI provider or incur API charges.
        </p>
        <button
          className={button}
          disabled={!traineeId || busy}
          onClick={() => void exportContext()}
        >
          {busy ? "Working…" : "Generate coaching prompt"}
        </button>
        {context && (
          <>
            <div className="flex flex-wrap gap-2">
              {context.readiness&&!context.readiness.readyForGeneration&&<p role="alert" className="w-full text-sm text-destructive">Complete the coaching profile before generation: {context.readiness.requiredMissing.join("; ")}</p>}
              {!!context.readiness?.otherMissing.length&&<p className="w-full text-sm text-muted-foreground">Other information not recorded: {context.readiness.otherMissing.join("; ")}</p>}
              <button className={button} disabled={context.readiness?.readyForGeneration===false} onClick={() => void copy()}>
                Copy prompt
              </button>
              <button className={button} onClick={download}>
                Download context JSON
              </button>
            </div>
            <details>
              <summary className="cursor-pointer py-2 text-sm font-semibold">
                Review prompt and context
              </summary>
              <textarea
                aria-label="Generated coaching prompt"
                readOnly
                className={control + " mt-2 font-mono text-xs"}
                rows={18}
                value={context.prompt}
              />
            </details>
          </>
        )}
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-xl font-semibold">2. Validate the AI response</h2>
        <p className="text-sm text-muted-foreground">
          Paste the returned JSON or choose a JSON file up to 1 MB. Use the
          schema from this workflow; export fresh review context before validating changes to an existing programme; existing Coach Review JSON imports remain
          available in Coach Review.
        </p>
        <input
          aria-label="Upload AI programme JSON"
          type="file"
          accept=".json,application/json"
          disabled={busy || !traineeId}
          onChange={(e) => void file(e.target.files?.[0])}
          className="min-h-11 max-w-full text-sm"
        />
        <textarea
          aria-label="AI programme JSON"
          className={control + " font-mono text-xs"}
          rows={14}
          disabled={busy || !traineeId}
          value={json}
          onChange={(e) => {
            setJson(e.target.value);
            setPreview(null);
          }}
          placeholder="Paste the complete programme JSON"
        />
        <button
          className={button}
          disabled={!traineeId || busy || !json.trim() || (mode==="review"&&!context?.baseVersionId)}
          onClick={() => void submit("validate")}
        >
          Validate proposal
        </button>
        {preview && (
          <div
            className="space-y-3 rounded-xl border bg-accent/40 p-4"
            aria-label="Validated AI proposal"
          >
            <h3 className="font-semibold">{preview.name}</h3>
            <p className="text-sm">
              {preview.days.length} workout days · {preview.exerciseCount}{" "}
              exercise slots · Validated against current catalogue and equipment
            </p>
            <ul className="list-inside list-disc text-sm">
              {preview.days.map((d, i) => (
                <li key={i}>
                  {d.name}: {d.exercises} exercises
                </li>
              ))}
            </ul>
            <p className="text-sm">
              Open the draft to edit prescriptions, review analysis, approve and
              assign. Importing alone does not publish or activate it.
            </p>
            <button
              className={button + " bg-primary text-primary-foreground"}
              disabled={busy}
              onClick={() => void submit("import")}
            >
              Import and open draft
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
