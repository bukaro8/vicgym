import {createHash} from "node:crypto";
import {Prisma,type PrismaClient} from "../src/generated/prisma/client";
import {assertAdminUser,type AuthenticatedUser} from "../src/lib/authorization";
export const exerciseCorrectionsVersion="exercise-corrections-2026-12-06";
export const singleLegCurlSlug="single-leg-seated-leg-curl";
const singleInstructions="Adjust the seated leg curl machine according to its setup instructions and keep the thighs and hips supported. Curl with one leg at a time through a controlled, comfortable range. Complete the prescribed repetitions on each leg. One logged set includes both legs; enter repetitions per leg, not the combined total.";
const singleTechnique="Keep the knee aligned with the machine pivot and avoid lifting the hips or swinging. Start with a manageable unilateral resistance. Use the weaker leg to choose the shared repetition count and match it on the other leg. Log the machine selector level; do not assume the bilateral working level is suitable for one leg.";
const latInstructions="Use the gym's established safe pulldown setup at fixed machine level 12. Enter only the total additional dumbbell weight in kilograms, summed across all added dumbbells; enter 0 when none is added. The fixed selector setting is not a kilogram value and must not be added or converted. Pull down with control while keeping the torso stable, then return smoothly.";
const latTechnique="Keep the machine setting at level 12. Use only the established, secure added-resistance arrangement. Avoid swinging or pulling behind the neck. Compare progression only with other additional-kilogram sessions at this fixed setup; historical selector levels are a separate measurement series.";
const checksum=createHash("sha256").update(JSON.stringify({singleLegCurlSlug,singleInstructions,singleTechnique,latInstructions,latTechnique,latMode:"ADDITIONAL_WEIGHT",singleMultiplier:2,latRequiresDumbbells:true})).digest("hex");
export async function applyExerciseCorrections(db:PrismaClient,actor:AuthenticatedUser,expectedLatRevisionId?:string){
 assertAdminUser(actor);
 return db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(83194721)`;
  const imported=await tx.catalogueImport.findUnique({where:{version:exerciseCorrectionsVersion}});
  if(imported){if(imported.checksum!==checksum)throw new Error("Correction checksum changed; create a new correction version");return {imported:false,version:exerciseCorrectionsVersion};}
  const curl=await tx.exercise.findUniqueOrThrow({where:{slug:"seated-leg-curl"},include:{muscles:true,requiredEquipment:true,media:true}});
  const lat=await tx.exercise.findUniqueOrThrow({where:{slug:"lat-pulldown"}});
  if(expectedLatRevisionId&&lat.currentRevisionId!==expectedLatRevisionId)throw new Error("Lat Pulldown changed after review; inspect the catalogue again");
  if(lat.loadTrackingType!=="MACHINE_LEVEL"||lat.loadEntryMode!=="STACK_TOTAL"||lat.repMode!=="TOTAL"||lat.measurementType!=="REPETITIONS"||Number(lat.loadMultiplier)!==1||lat.deletedAt||lat.mergedIntoId)throw new Error("Unexpected Lat Pulldown conventions; no changes applied");
  if(curl.loadTrackingType!=="MACHINE_LEVEL"||curl.loadEntryMode!=="STACK_TOTAL"||Number(curl.loadMultiplier)!==1||curl.repMode!=="TOTAL"||curl.measurementType!=="REPETITIONS"||curl.deletedAt||curl.mergedIntoId)throw new Error("Unexpected bilateral curl definition; no changes applied");
  if(await tx.exercise.findUnique({where:{slug:singleLegCurlSlug}}))throw new Error("Single-leg curl already exists; review it instead of duplicating it");
  const unilateral=await tx.exercise.create({data:{slug:singleLegCurlSlug,name:"Single-Leg Seated Leg Curl",aliases:["Seated Single-Leg Curl","Unilateral Seated Leg Curl"],active:curl.active,equipmentId:curl.equipmentId,measurementType:"REPETITIONS",defaultTargetReps:curl.defaultTargetReps,defaultRestSeconds:curl.defaultRestSeconds,repMode:"PER_SIDE",loadTrackingType:curl.loadTrackingType,loadEntryMode:curl.loadEntryMode,loadMultiplier:Number(curl.loadMultiplier)*2,movementPattern:curl.movementPattern,variationTags:[...new Set([...curl.variationTags,"unilateral"])],instructions:singleInstructions,techniqueGuidance:singleTechnique}});
  await tx.exerciseMuscle.createMany({data:curl.muscles.map(m=>({exerciseId:unilateral.id,muscleId:m.muscleId,role:m.role}))});
  await tx.exerciseRequiredEquipment.createMany({data:curl.requiredEquipment.map(e=>({exerciseId:unilateral.id,equipmentId:e.equipmentId}))});
  for(const m of curl.media.filter(m=>!m.disabled)){const {id,createdAt,updatedAt,...copy}=m;void id;void createdAt;void updatedAt;await tx.exerciseMedia.create({data:{...copy,exerciseId:unilateral.id}});}
  await tx.$queryRaw`SELECT publish_exercise_revision(${unilateral.id}::uuid)`;
  const dumbbells=await tx.equipment.findUniqueOrThrow({where:{slug:"dumbbells"}});
  await tx.exerciseRequiredEquipment.createMany({data:[{exerciseId:lat.id,equipmentId:dumbbells.id}],skipDuplicates:true});
  await tx.exercise.update({where:{id:lat.id},data:{loadTrackingType:"KILOGRAM",loadEntryMode:"ADDITIONAL_WEIGHT",loadMultiplier:1,instructions:latInstructions,techniqueGuidance:latTechnique}});
  await tx.$queryRaw`SELECT publish_exercise_revision(${lat.id}::uuid)`;
  await tx.catalogueImport.create({data:{version:exerciseCorrectionsVersion,checksum}});
  return {imported:true,version:exerciseCorrectionsVersion,singleLegCurlId:unilateral.id,latPulldownId:lat.id};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000});
}
