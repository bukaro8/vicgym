"use client";
import { InteractiveProgrammeReview } from "./interactive-programme-review";
import type { BuilderDocument } from "@/lib/programme-builder";
import type { ReviewEditorData } from "@/lib/programme-review-editor";
import {ProgrammePublicationControls} from "./programme-publication-controls";
import {CoachingValidationMessage} from "./coaching-validation-message";
import {ProgrammePublicationDetails} from "./programme-publication-details";
import type {ProgrammePublicationDetails as Details} from "@/lib/programme-changes";
import { useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, Plus, ClipboardCheck, ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { MAX_AI_JSON_BYTES } from "@/lib/ai-programme";
const control =
  "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border bg-background px-4 py-2 text-sm font-semibold disabled:opacity-50";
const primaryButton=cn(button,"border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary/90");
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
  const [activate,setActivate]=useState(false),[confirmed,setConfirmed]=useState(false),[publication,setPublication]=useState<{id:string;token:string;revision:number;versionNumber:number;summary:string;warnings:string[];details:Details;editor?:ReviewEditorData}|null>(null);
  const [adjusted, setAdjusted] = useState(false);
  function clearPublication(){setAdjusted(false);setPublication(null);setConfirmed(false);}
  const [preview, setPreview] = useState<{
    name: string;
    exerciseCount: number;
    days: Array<{ name: string; exercises: number }>;
  } | null>(null);
  function select(id: string) {
    generation.current++;
    clearPublication();
    setActivate(false);
    setTraineeId(id);
    setContext(null);
    setJson("");
    setPreview(null);
    setError("");
    setNotice("");
  }
  async function exportContext() {
    clearPublication();
    setPreview(null);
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
  async function submit(action: "validate" | "import", forPublication=false) {
    clearPublication();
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
      if (action === "import"){
        if(forPublication){
          const r=await fetch("/api/admin/programmes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"preview",id:result.draftId,revision:result.revision,activate,...(mode==="review"?{expectedActiveVersionId:context?.baseVersionId}:{})})});
          const preview=await r.json();if(!r.ok)throw new Error(preview.error);
          setPublication({...preview,id:result.draftId});
        }else router.push(`/admin/programmes/${result.draftId}`);
      }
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
    clearPublication();
    setPreview(null);
    setError("");
    if (file.size > MAX_AI_JSON_BYTES) {
      setError("Select a JSON file smaller than 1 MB.");
      return;
    }
    const version = generation.current;
    try {
      const text = await file.text();
      if (version === generation.current) {setJson(text);clearPublication();setPreview(null);}
    } catch {
      setError("The selected file could not be read. Paste its JSON instead.");
    }
  }
  async function saveReview(document: BuilderDocument) {
    if (!publication) throw new Error("Load a publication preview first.");
    setBusy(true); setConfirmed(false); setError("");
    try {
      const savedResponse = await fetch("/api/admin/programmes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", id: publication.id, revision: publication.revision, document, traineeId }) });
      const saved = await savedResponse.json();
      if (!savedResponse.ok) throw new Error(saved.error);
      setPublication(current => current ? { ...current, revision: saved.revision } : null);
      const response = await fetch("/api/admin/programmes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", id: publication.id, revision: saved.revision, activate, ...(mode === "review" ? { expectedActiveVersionId: context?.baseVersionId } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPublication({ ...result, id: publication.id }); setAdjusted(false);
    } finally { setBusy(false); }
  }
  async function publish(){
    if(!publication||!confirmed||adjusted)return;
    setBusy(true);setError("");
    try{
      const r=await fetch("/api/admin/programmes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"publish",id:publication.id,revision:publication.revision,token:publication.token,confirmation:"PUBLISH_PROGRAMME"})});
      const result=await r.json();if(!r.ok)throw new Error(result.error);
      setNotice(`Published immutable programme version ${result.versionNumber??publication.versionNumber}${activate?" and assigned it for future workouts":" without changing the current assignment"}. Existing workouts are unchanged.`);
      clearPublication();setPreview(null);setContext(null);setJson("");router.refresh();
    }catch(e){clearPublication();setError(e instanceof Error?e.message:"Publication failed. Preview again.");}finally{setBusy(false);}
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
      <nav aria-label="Coaching navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b pb-4 text-sm font-semibold text-primary">
        <Link href="/admin/programmes" className="inline-flex min-h-11 items-center gap-2 hover:underline"><ArrowLeft className="size-4" aria-hidden="true"/>All programmes</Link>
        <Link href="/admin/users" className="inline-flex min-h-11 items-center gap-2 hover:underline">Trainees<ArrowRight className="size-4" aria-hidden="true"/></Link>
        {traineeId&&<Link href={`/admin/users/${traineeId}?tab=profile`} className="inline-flex min-h-11 items-center gap-2 hover:underline">Manage coaching profile →</Link>}
      </nav>
      <header><p className="text-sm font-semibold text-primary">Administrator coaching</p><h1 className="mt-1 text-3xl font-semibold">AI Coaching</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">Choose a trainee, then create a new personalised plan or review their current programme. Generate a prompt for ChatGPT or another AI service, import the response, and approve the proposal before publication.</p></header>
      <label className="block max-w-xl text-sm font-semibold">1. Choose a trainee
        <select aria-label="Coaching trainee" className={control+" mt-2"} disabled={busy} value={traineeId} onChange={e=>select(e.target.value)}><option value="">Select a trainee</option>{trainees.map(t=><option key={t.id} value={t.id}>{t.email}</option>)}</select>
      </label>
      <fieldset disabled={busy} className="min-w-0"><legend className="mb-3 text-sm font-semibold">2. Choose a coaching task</legend><div className="grid gap-3 md:grid-cols-2">
        {([{value:"create",title:"Create a programme",description:"Build a new personalised plan from the trainee’s goals, preferences and available equipment.",detail:"Creates a separate programme draft.",icon:Plus},{value:"review",title:"Review an existing programme",description:"Optimise the trainee’s current plan using completed training, effort ratings and performance trends.",detail:"Proposes a new version of the current programme.",icon:ClipboardCheck}] as const).map(({value,title,description,detail,icon:Icon})=><label key={value} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 sm:p-5 ${mode===value?"border-primary bg-primary/5 ring-1 ring-primary/20":"bg-card"} ${busy?"opacity-60":""}`}><input type="radio" name="coaching-task" value={value} checked={mode===value} onChange={()=>{setMode(value);select(traineeId);}} className="mt-1 shrink-0 accent-primary"/><span className="min-w-0"><span className="flex items-center gap-2 font-semibold"><Icon className="size-4 shrink-0 text-primary" aria-hidden="true"/>{title}</span><span className="mt-2 block text-sm leading-6 text-muted-foreground">{description}</span><span className="mt-3 block text-xs font-medium text-primary">{detail}</span></span></label>)}
      </div></fieldset>
      <section aria-label="Generate coaching prompt" className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl"><h2 className="font-semibold">{mode==="create"?"Create a personalised programme":"Review and optimise the current programme"}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{traineeId?"Ready to prepare the selected trainee’s coaching context.":"Select a trainee to get started."} Existing assignments stay unchanged until you approve publication and assignment.</p></div>
        <button type="button" className={cn(primaryButton,"min-h-12 w-full shrink-0 gap-2 px-6 sm:w-auto")} disabled={!traineeId||busy} onClick={()=>void exportContext()}><Sparkles className="size-4" aria-hidden="true"/>{busy?"Working…":"Generate coaching prompt"}</button>
      </section>
      {error && <CoachingValidationMessage error={error}/>}
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-sm text-primary">
          {notice}
        </p>
      )}
      <details open={!publication} className="space-y-4"><summary className="cursor-pointer py-2 text-sm font-semibold">Coaching context and programme response</summary>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-xl font-semibold">Coaching context</h2>
        <p className="text-sm text-muted-foreground">
          Includes training preferences, reported limitations, the current plan,
          recent completed performance and eligible catalogue definitions.
          Account identifiers and email addresses are omitted from structured
          exports. Review free-text notes before sharing them externally. VicGym
          does not contact an AI provider or incur API charges.
        </p>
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
                Advanced: coaching prompt and context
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
        <h2 className="text-xl font-semibold">Import and review the AI response</h2>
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
        <details><summary className="cursor-pointer py-2 text-sm font-semibold">Advanced: paste programme JSON</summary>
        <textarea
          aria-label="AI programme JSON"
          className={control + " font-mono text-xs"}
          rows={14}
          disabled={busy || !traineeId}
          value={json}
          onChange={(e) => {
            setJson(e.target.value);
            clearPublication();
            setPreview(null);
          }}
          placeholder="Paste the complete programme JSON"
        /></details>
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
              Preview the complete proposal below and approve it here, or optionally open the visual builder. Importing alone never publishes or assigns.
            </p>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={activate} disabled={busy} onChange={e=>{setActivate(e.target.checked);clearPublication();}}/>Assign this version to the trainee after approval</label>
            <button className={primaryButton} disabled={busy} onClick={()=>void submit("import",true)}>Preview publication</button>
            <button
              className={button}
              disabled={busy}
              onClick={() => void submit("import")}
            >
              Import and open draft
            </button>
          </div>
        )}
      </section>
      </details>
      {publication&&<section aria-label="AI publication preview" className="relative min-w-0 space-y-4 rounded-2xl border border-primary/30 bg-card p-3 sm:p-6">
        <h2 className="text-xl font-semibold">Review version {publication.versionNumber}</h2>
        <p className="text-sm text-muted-foreground">{publication.summary}</p>
        <ProgrammePublicationControls confirmed={confirmed} disabled={busy||adjusted} working={busy} onConfirm={setConfirmed} onPublish={()=>void publish()} onCancel={clearPublication} confirmation="I reviewed all changes, the trainee and the assignment choice." publishLabel="Approve and publish programme" trainee={trainees.find(t=>t.id===traineeId)?.email??"Selected trainee"} version={publication.versionNumber} activate={activate}/>
        {publication.warnings.map(w=><p key={w} className="rounded-xl border border-amber-200 p-3 text-sm text-amber-800 dark:text-amber-200">{w}</p>)}
        {publication.editor ? <InteractiveProgrammeReview key={publication.id} data={publication.editor} versionNumber={publication.versionNumber} busy={busy} onDirty={dirty => { setConfirmed(false); setAdjusted(dirty); }} onSave={saveReview} /> : <ProgrammePublicationDetails details={publication.details} versionNumber={publication.versionNumber}/>}
      </section>}
    </div>
  );
}
