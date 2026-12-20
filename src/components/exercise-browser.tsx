"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { ExerciseCatalogueFilters } from "./exercise-catalogue-option";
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
const control = "min-h-11 w-full rounded-xl border border-input bg-card pl-11 pr-3 py-2 text-base";
export function ExerciseBrowser({ exercises }: { exercises: ExerciseBrowseEntry[] }) {
  const [query, setQuery] = useState(""), [muscle, setMuscle] = useState(""), [equipment, setEquipment] = useState(""), [limit, setLimit] = useState(24);
  const muscles = [...new Set(exercises.flatMap(e => e.muscles.map(m => m.muscle.groupName ?? m.muscle.name)))].sort();
  const equipmentNames = [...new Set(exercises.flatMap(e => e.equipmentNames))].sort();
  const results = exercises.filter(e =>
    (!muscle || e.muscles.some(m => (m.muscle.groupName ?? m.muscle.name) === muscle)) &&
    (!equipment || e.equipmentNames.includes(equipment)) &&
    matchesCatalogueSearch(query, [e.name, e.slug, ...e.aliases, ...e.equipmentNames, ...e.muscles.flatMap(m => [m.muscle.name, m.muscle.groupName ?? ""])])
  );
  return <section className="mt-5 space-y-3" aria-label="Browse exercises">
    <div className="space-y-3">
      <label className="relative block"><span className="sr-only">Search exercises</span><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" /><input type="search" className={control} placeholder="Search exercises" value={query} maxLength={200} onChange={e => { setQuery(e.target.value); setLimit(24); }} /></label>
      <ExerciseCatalogueFilters muscles={muscles} equipment={equipmentNames} muscle={muscle} gear={equipment} onMuscle={v=>{setMuscle(v);setLimit(24);}} onEquipment={v=>{setEquipment(v);setLimit(24);}}/>
      <div className="flex items-center justify-between gap-3"><p role="status" className="text-sm text-muted-foreground">{results.length} exercise{results.length === 1 ? "" : "s"}</p><button className="min-h-11 rounded-xl px-3 text-sm font-semibold text-primary" onClick={() => { setQuery(""); setMuscle(""); setEquipment(""); setLimit(24); }}>Clear filters</button></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{results.slice(0, limit).map(e => <ExerciseCard key={e.id} exercise={e} />)}</div>
    {!results.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No exercises match. Try fewer terms or clear the filters.</p>}
    {results.length > limit && <button className="min-h-11 w-full rounded-xl border px-4 text-sm font-semibold" onClick={() => setLimit(value => value + 24)}>Show more exercises</button>}
  </section>;
}
