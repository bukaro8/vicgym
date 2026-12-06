import type {PrismaClient} from "@/generated/prisma/client";
import {assertAdminUser,type AuthenticatedUser} from "@/lib/authorization";
import {createProgrammeDraft,saveProgrammeDraft,previewProgrammeDraft,publishProgrammeDraft} from "./programme-builder";
import {getActiveProgramme} from "./active-programme";
import type {BuilderDocument} from "@/lib/programme-builder";
/** Explicit operator action only. Never called from startup or workout creation. */
export async function upgradeActivePulldownProgrammes(db:PrismaClient,actor:AuthenticatedUser){
 assertAdminUser(actor);
 const lat=await db.exercise.findUniqueOrThrow({where:{slug:"lat-pulldown"}});
 if(lat.loadTrackingType!=="KILOGRAM"||lat.loadEntryMode!=="ADDITIONAL_WEIGHT"||!lat.currentRevisionId)throw new Error("Publish the corrected pulldown catalogue revision first");
 const settings=await db.appSettings.findMany({where:{activeProgramId:{not:null},user:{status:"ACTIVE",role:"USER"}},select:{userId:true}}),results:Array<{programId:string;versionId:string}>=[];
 for(const setting of settings){
  const program=await getActiveProgramme(db,setting.userId);if(!program?.activeVersion)continue;
  const slots=program.activeVersion.days.flatMap(d=>d.workoutExercises).filter(s=>s.exerciseId===lat.id);
  if(!slots.length||slots.every(s=>s.loadTrackingTypeSnapshot==="KILOGRAM"&&s.loadEntryModeSnapshot==="ADDITIONAL_WEIGHT"))continue;
  if(slots.some(s=>s.loadTrackingTypeSnapshot!=="MACHINE_LEVEL"||s.loadEntryModeSnapshot!=="STACK_TOTAL"))throw new Error("Unexpected active pulldown measurement convention; review this programme manually");
  const latest=await db.programVersion.findFirst({where:{programId:program.id},orderBy:{versionNumber:"desc"},select:{id:true}});
  if(latest?.id!==program.activeVersionId)throw new Error("A programme has a newer inactive version; review it before refreshing pulldown prescriptions");
  const draft=await createProgrammeDraft(db,actor,{programId:program.id});
  const document=draft.document as BuilderDocument;
  for(const day of document.days)for(const slot of day.exercises)if(slot.exerciseId===lat.id){
   slot.exerciseRevisionId=lat.currentRevisionId;slot.loadTrackingType="KILOGRAM";slot.loadEntryMode="ADDITIONAL_WEIGHT";slot.loadValue=null;slot.legacyWeightKg=null;
   slot.progressionTarget="Compare added kilograms only. Keep the machine fixed at level 12; do not convert or increase historical selector levels.";
   slot.coachingNotes=[slot.coachingNotes,"Current resistance convention: enter only total additional dumbbell weight (kg); fixed machine level 12 is not entered. No starting kilograms were inferred from historical levels."].filter(Boolean).join("\n");
  }
  const saved=await saveProgrammeDraft(db,actor,draft.id,draft.revision,document,setting.userId);
  const preview=await previewProgrammeDraft(db,actor,draft.id,saved.revision,true,program.activeVersionId!);
  const result=await publishProgrammeDraft(db,actor,draft.id,saved.revision,preview.token);
  results.push({programId:program.id,versionId:result.versionId});
 }
 return {updatedProgrammes:results.length,versions:results};
}
