"use client";

import { useState } from "react";
import { ExerciseCard } from "./exercise-card";
import { matchesCatalogueSearch } from "@/lib/catalogue-search";

export type ExerciseBrowseEntry = {
  id: string; slug: string; name: string; aliases: string[];
  defaultTargetReps: number;
  media: Array<{ storagePath: string; altText: string; role: string; kind?: string; disabled?: boolean; provider?: string }>;
  equipment: { name: string; type: string; media: Array<{ storagePath: string; altText: string; role: string; kind?: string }> } | null;
  equipmentNames: string[];
  muscles: Array<{ role: string; muscle: { name: string; groupName: string | null } }>;
};
const control = "min-h-11 w-full rounded-xl border bg-background px-3 py-2 text-base";
export function ExerciseBrowser({ exercises }: { exercises: ExerciseBrowseEntry[] }) {
  const [query, setQuery] = useState(""), [muscle, setMuscle] = useState(""), [equipment, setEquipment] = useState(""), [limit, setLimit] = useState(24);
  const muscles = [...new Set(exercises.flatMap(e => e.muscles.map(m => m.muscle.groupName ?? m.muscle.name)))].sort();
  const equipmentNames = [...new Set(exercises.flatMap(e => e.equipmentNames))].sort();
  const results = exercises.filter(e =>
    (!muscle || e.muscles.some(m => (m.muscle.groupName ?? m.muscle.name) === muscle)) &&
    (!equipment || e.equipmentNames.includes(equipment)) &&
    matchesCatalogueSearch(query, [e.name, e.slug, ...e.aliases, ...e.equipmentNames, ...e.muscles.flatMap(m => [m.muscle.name, m.muscle.groupName ?? ""])])
  );
  return <section className="mt-6 space-y-4" aria-label="Browse exercises">
    <div className="space-y-3 rounded-2xl border bg-card p-3 sm:p-4">
      <label className="block text-sm font-semibold">Search exercises<input type="search" className={control + " mt-2"} placeholder="Try incline chest or dumbbell back" value={query} maxLength={200} onChange={e => { setQuery(e.target.value); setLimit(24); }} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">Muscle group<select className={control + " mt-1 text-sm"} value={muscle} onChange={e => { setMuscle(e.target.value); setLimit(24); }}><option value="">All muscles</option>{muscles.map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="text-sm font-medium">Equipment<select className={control + " mt-1 text-sm"} value={equipment} onChange={e => { setEquipment(e.target.value); setLimit(24); }}><option value="">All equipment</option>{equipmentNames.map(name => <option key={name}>{name}</option>)}</select></label>
      </div>
      <div className="flex items-center justify-between gap-3"><p role="status" className="text-sm text-muted-foreground">{results.length} exercise{results.length === 1 ? "" : "s"}</p><button className="min-h-11 rounded-xl px-3 text-sm font-semibold text-primary" onClick={() => { setQuery(""); setMuscle(""); setEquipment(""); setLimit(24); }}>Clear filters</button></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{results.slice(0, limit).map(e => <ExerciseCard key={e.id} exercise={e} />)}</div>
    {!results.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No exercises match. Try fewer terms or clear the filters.</p>}
    {results.length > limit && <button className="min-h-11 w-full rounded-xl border px-4 text-sm font-semibold" onClick={() => setLimit(value => value + 24)}>Show more exercises</button>}
  </section>;
}
