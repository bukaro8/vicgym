import "dotenv/config";
import {getPrisma} from "../src/lib/prisma";
import {applyExerciseCorrections,exerciseCorrectionsVersion} from "../prisma/exercise-corrections";
import {upgradeActivePulldownProgrammes} from "../src/server/exercise-correction-programmes";
const db=getPrisma();
async function main(){
 const args=process.argv.slice(2),apply=args.includes("--apply"),refresh=args.includes("--refresh-active-programmes");
 if(args.some(a=>!a.startsWith("--expected-lat-revision=")&&!["--apply","--refresh-active-programmes"].includes(a)))throw new Error("Use --apply [--refresh-active-programmes] [--expected-lat-revision=UUID]");
 const expected=args.find(a=>a.startsWith("--expected-lat-revision="))?.split("=")[1];
 const actor=await db.user.findFirst({where:{role:"ADMIN",status:"ACTIVE"},select:{id:true,email:true,role:true}});if(!actor)throw new Error("An active administrator is required");
 const current=await db.exercise.findMany({where:{slug:{in:["lat-pulldown","seated-leg-curl","single-leg-seated-leg-curl"]}},select:{id:true,slug:true,currentRevisionId:true,repMode:true,loadTrackingType:true,loadEntryMode:true}});
 console.log(JSON.stringify({version:exerciseCorrectionsVersion,apply,refreshActiveProgrammes:refresh,exercises:current}));
 if(!apply)return;
 console.log(JSON.stringify(await applyExerciseCorrections(db,actor,expected)));
 if(refresh){const result=await upgradeActivePulldownProgrammes(db,actor);console.log(JSON.stringify({updatedProgrammes:result.updatedProgrammes}));}
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Correction failed");process.exitCode=1;}).finally(()=>db.$disconnect());
