import { buildVisualProgrammeReview } from "./programme-review";
import type { BuilderDocument, BuilderSlot, BuilderProfile } from "./programme-builder";
import { formatLoad } from "./load-tracking";
export function describePrescription(slot:BuilderSlot,name:string){
 return `${name} [${slot.exerciseId}] · revision ${slot.exerciseRevisionId??"legacy"} · ${slot.sets} × ${slot.measurementType==="DURATION"?`${slot.targetDurationSeconds}s`: `${slot.targetReps} reps`} · ${formatLoad(slot.loadTrackingType,slot.loadEntryMode,slot.loadValue,{legacyWeightKg:slot.legacyWeightKg,blank:"Load not set"})} (${slot.loadTrackingType??"legacy"}/${slot.loadEntryMode??"legacy"}) · rest ${slot.restSeconds}s · auto-rest ${slot.autoRest?"on":"off"} · RPE ${slot.targetRpe??"not set"}${slot.progressionTarget?` · Progression: ${slot.progressionTarget}`:""}${slot.coachingNotes?` · Coaching: ${slot.coachingNotes}`:""}`;
}
export function programmePublicationDetails(previous:BuilderDocument|null,document:BuilderDocument,names:Record<string,string>,sources?:{catalogue:BuilderProfile[];profiles:Record<string,BuilderProfile>}){
 const describe=(s:BuilderSlot)=>describePrescription(s,names[s.exerciseId]??s.exerciseId);
 const schedule=(d:BuilderDocument)=>d.weeklySchedule?.map(k=>d.days.find(day=>day.key===k)?.slug??null)??null;
 const changes:string[]=[];
 if(previous){
  if(previous.name!==document.name)changes.push(`Programme renamed: ${previous.name} → ${document.name}`);
  if(previous.notes!==document.notes)changes.push(`Programme notes: ${previous.notes||"None"} → ${document.notes||"None"}`);
  if(JSON.stringify(schedule(previous))!==JSON.stringify(schedule(document)))changes.push(`Weekly schedule (Mon–Sun): ${JSON.stringify(schedule(previous))} → ${JSON.stringify(schedule(document))}`);
  for(const day of previous.days)if(!document.days.some(d=>d.slug===day.slug))changes.push(`Removed day: ${day.name} [${day.slug}]`,...day.exercises.map(s=>`Removed from ${day.slug}: ${describe(s)}`));
 }
 for(const [i,day] of document.days.entries()){
  const old=previous?.days.find(d=>d.slug===day.slug);
  if(!old)changes.push(`Added day: ${day.name} [${day.slug}] at position ${i+1}`);
  else{
   if(old.name!==day.name)changes.push(`Day renamed [${day.slug}]: ${old.name} → ${day.name}`);
   const beforeIndex=previous!.days.indexOf(old);
   if(beforeIndex!==i)changes.push(`Day reordered [${day.slug}]: ${beforeIndex+1} → ${i+1}`);
   for(const slot of old.exercises)if(!day.exercises.some(e=>e.exerciseId===slot.exerciseId))changes.push(`Removed from ${day.slug}: ${describe(slot)}`);
  }
  for(const [j,slot] of day.exercises.entries()){
   const before=old?.exercises.find(e=>e.exerciseId===slot.exerciseId);
   if(!before)changes.push(`Added to ${day.slug} at position ${j+1}: ${describe(slot)}`);
   else{
    if(old!.exercises.indexOf(before)!==j)changes.push(`Exercise reordered in ${day.slug}: ${names[slot.exerciseId]??slot.exerciseId} · ${old!.exercises.indexOf(before)+1} → ${j+1}`);
    if(describe(before)!==describe(slot))changes.push(`Changed in ${day.slug}: ${describe(before)} → ${describe(slot)}`);
   }
  }
 }
 return {...(sources?{visual:buildVisualProgrammeReview(previous,document,sources.catalogue,sources.profiles)}:{}),changes,programme:{name:document.name,slug:document.slug,notes:document.notes,weeklySchedule:schedule(document),days:document.days.map(d=>({slug:d.slug,name:d.name,exercises:d.exercises.map(describe)}))}};
}
export type ProgrammePublicationDetails=ReturnType<typeof programmePublicationDetails>;
