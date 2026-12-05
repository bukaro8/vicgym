"use client";
import {useRouter} from "next/navigation";
import { useEffect, useState } from "react";
import { coachingProfileSchema, emptyCoachingProfile, type CoachingProfileInput } from "@/lib/coaching-profile";
import { trainingGoals, trainingExperiences, limitationAreas } from "@/lib/onboarding";
const control = "mt-1 min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const label = (s: string) => s.toLowerCase().replaceAll("_", " ");
export function CoachingProfileEditor({ userId, equipment, exercises }: {
    userId: string;
    equipment: Array<{
        id: string;
        name: string;
        available: boolean;
    }>;
    exercises: Array<{
        id: string;
        name: string;
    }>;
}) {
    const [value, setValue] = useState<CoachingProfileInput>(emptyCoachingProfile), [updatedAt, setUpdatedAt] = useState<string | null>(null), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
    const router=useRouter();
    const endpoint = `/api/admin/users/${userId}/coaching-profile`;
    useEffect(() => { let ignore = false; fetch(endpoint, { cache: "no-store" }).then(async (r) => { const body = await r.json(); if (!r.ok)
        throw new Error(body.error); if (!ignore) {
        setValue(body.value);
        setUpdatedAt(body.updatedAt);
        setLoaded(true);
    } }).catch(e => { if (!ignore)
        setError(e instanceof Error ? e.message : "Could not load profile"); }); return () => { ignore = true; }; }, [endpoint]);
    function field<K extends keyof CoachingProfileInput>(key: K, v: CoachingProfileInput[K]) { setValue(p => ({ ...p, [key]: v })); setNotice(""); }
    function toggle(key: "availableEquipmentIds" | "excludedExerciseIds", id: string) { field(key, value[key].includes(id) ? value[key].filter(e => e !== id) : [...value[key], id]); }
    async function save() { setError(""); setNotice(""); const parsed = coachingProfileSchema.safeParse(value); if (!parsed.success) {
        setError(parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("\n"));
        return;
    } setBusy(true); try {
        const r = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile: parsed.data, updatedAt }) });
        const body = await r.json();
        if (!r.ok)
            throw new Error(body.error);
        setUpdatedAt(body.updatedAt);
        router.refresh();
        setNotice(body.readiness.readyForGeneration ? "Coaching profile saved. Ready for programme generation." : "Profile saved. Still needed: " + body.readiness.requiredMissing.join("; "));
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Save failed");
    }
    finally {
        setBusy(false);
    } }
    const texts = [['trainingObjectives', 'Training objectives'], ['personalPriorities', 'Training priorities'], ['trainingPreferences', 'Training preferences'], ['limitationsText', 'Physical limitation details'], ['exerciseRestrictions', 'Exercise restrictions and movement guidance'], ['adminCoachingNotes', 'Administrator coaching notes']] as const;
    return <section className="mt-5 rounded-2xl border bg-card p-5"><h2 className="text-lg font-semibold">Manage coaching profile</h2><p className="mt-2 text-sm text-muted-foreground">Unknown answers stay unknown. Saving does not assign a programme or complete onboarding. Administrator notes are included in coaching exports; review them before sharing externally.</p>
 {error && <p role="alert" className="mt-3 whitespace-pre-wrap text-sm text-destructive">{error}</p>}{notice && <p role="status" className="mt-3 text-sm text-primary">{notice}</p>}
 {!loaded ? <p className="mt-3 text-sm">{error ? "Reload this page to retry." : "Loading profile…"}</p> : <form onSubmit={e => { e.preventDefault(); void save(); }}><fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-2">
 <label className="text-sm">Primary goal<select className={control} value={value.goal ?? ""} onChange={e => field("goal", (e.target.value || null) as CoachingProfileInput['goal'])}><option value="">Not recorded</option>{trainingGoals.map(x => <option key={x} value={x}>{label(x)}</option>)}</select></label>
 <label className="text-sm">Experience level<select className={control} value={value.experience ?? ""} onChange={e => field("experience", (e.target.value || null) as CoachingProfileInput['experience'])}><option value="">Not recorded</option>{trainingExperiences.map(x => <option key={x} value={x}>{label(x)}</option>)}</select></label>
 <label className="text-sm">Training days per week<input className={control} type="number" min={1} max={7} value={value.trainingDaysPerWeek ?? ""} onChange={e => field("trainingDaysPerWeek", e.target.value ? Number(e.target.value) : null)}/></label>
 <label className="text-sm">Session duration (minutes)<input className={control} type="number" min={10} max={240} value={value.sessionLengthMinutes ?? ""} onChange={e => field("sessionLengthMinutes", e.target.value ? Number(e.target.value) : null)}/></label>
 <div className="sm:col-span-2"><p className="text-sm">Preferred training days (optional)</p><div className="mt-2 flex flex-wrap gap-3">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => <label key={day} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.preferredTrainingDays.includes(i)} onChange={() => field("preferredTrainingDays", value.preferredTrainingDays.includes(i) ? value.preferredTrainingDays.filter(d => d !== i) : [...value.preferredTrainingDays, i])}/>{day}</label>)}</div></div>
 <label className="text-sm sm:col-span-2">Physical limitations<select className={control} value={value.limitationsStatus} onChange={e => { const status = e.target.value as CoachingProfileInput['limitationsStatus']; setValue(p => ({ ...p, limitationsStatus: status, ...(status === 'NONE' ? { limitationsText: '', limitationAreas: [] } : {}) })); }}><option value="UNKNOWN">Not confirmed</option><option value="NONE">Confirmed: none reported</option><option value="REPORTED">Limitations reported</option></select></label>
 {value.limitationsStatus === 'REPORTED' && <div className="sm:col-span-2 flex flex-wrap gap-3">{limitationAreas.map(area => <label className="flex min-h-11 items-center gap-2 text-sm" key={area}><input type="checkbox" checked={value.limitationAreas.includes(area)} onChange={() => field("limitationAreas", value.limitationAreas.includes(area) ? value.limitationAreas.filter(a => a !== area) : [...value.limitationAreas, area])}/>{label(area)}</label>)}</div>}
 {texts.map(([key, title]) => <label key={key} className="text-sm sm:col-span-2">{title}<textarea className={control} rows={3} maxLength={key === 'adminCoachingNotes' ? 5000 : 2000} disabled={key === 'limitationsText' && value.limitationsStatus === 'NONE'} value={value[key]} onChange={e => field(key, e.target.value)}/></label>)}
 <div className="sm:col-span-2"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.equipmentRestricted} onChange={e => field("equipmentRestricted", e.target.checked)}/>Limit to selected equipment</label><p className="text-xs text-muted-foreground">Otherwise inherit available gym equipment. An empty restricted selection permits equipment-free exercises only. Globally unavailable equipment remains unavailable.</p>{value.equipmentRestricted && <div className="mt-2 max-h-64 overflow-auto rounded-xl border p-3">{equipment.map(e => <label key={e.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.availableEquipmentIds.includes(e.id)} onChange={() => toggle('availableEquipmentIds', e.id)}/>{e.name}{!e.available ? ' (unavailable)' : ''}</label>)}</div>}</div>
 <details className="sm:col-span-2"><summary className="cursor-pointer py-2 text-sm font-semibold">Exclude specific exercises ({value.excludedExerciseIds.length})</summary><div className="max-h-64 overflow-auto rounded-xl border p-3">{exercises.map(e => <label key={e.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={value.excludedExerciseIds.includes(e.id)} onChange={() => toggle('excludedExerciseIds', e.id)}/>{e.name}</label>)}</div></details>
 <button type="submit" className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">{busy ? 'Saving…' : 'Save coaching profile'}</button>
 </fieldset></form>}</section>;
}
