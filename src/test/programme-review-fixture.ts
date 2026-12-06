import { defaultBuilderSlot, type BuilderDocument, type BuilderProfile } from "@/lib/programme-builder";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
function profile(n:number,name:string,muscle:string):BuilderProfile{
 return {id:id(n),revisionId:id(n+100),slug:name.toLowerCase().replaceAll(" ","-"),name,aliases:[],active:true,available:true,measurementType:"REPETITIONS",defaultTargetReps:12,defaultDurationSeconds:null,defaultRestSeconds:60,loadTrackingType:"KILOGRAM",loadEntryMode:"PER_DUMBBELL",loadMultiplier:2,repMode:"TOTAL",muscles:[{slug:muscle,name:muscle,groupName:muscle,role:"PRIMARY"}],equipment:["Dumbbells"],imagePath:`https://res.cloudinary.com/test/image/upload/${n}.webp`,videoPath:`https://res.cloudinary.com/test/video/upload/${n}.mp4`};
}
export function programmeReviewFixture(){
 const press=profile(1,"Current press","Chest"),fly=profile(2,"Chest fly","Chest"),row=profile(3,"Cable row","Back"),curl=profile(4,"Biceps curl","Arms"),plank={...profile(5,"Plank","Core"),measurementType:"DURATION" as const,defaultDurationSeconds:30,loadTrackingType:"BODYWEIGHT" as const,loadEntryMode:"BODYWEIGHT" as const};
 const oldPress={...press,revisionId:id(201),name:"Original press"};
 const catalogue=[press,fly,row,curl,plank],profiles=Object.fromEntries([...catalogue,oldPress].map(p=>[p.revisionId!,p]));
 const upper={key:id(11),slug:"upper",name:"Upper",exercises:[{...defaultBuilderSlot(oldPress),loadValue:10},{...defaultBuilderSlot(row),loadValue:12},{...defaultBuilderSlot(curl),loadValue:8}]};
 const previous:BuilderDocument={name:"Original plan",slug:"strength",notes:"Maintain capacity",weeklySchedule:[upper.key,null,id(12),null,upper.key,null,null],days:[upper,{key:id(12),slug:"lower",name:"Old lower day",exercises:[defaultBuilderSlot(plank)]}]};
 const proposed:BuilderDocument={name:"Strength and balance",slug:"strength",notes:"Preserve weekly capacity; improve exercise comfort.",weeklySchedule:[upper.key,null,id(13),null,upper.key,null,null],days:[{...upper,name:"Upper strength",exercises:[{...defaultBuilderSlot(fly),loadValue:6},{...upper.exercises[1],sets:4,restSeconds:90},upper.exercises[2]]},{key:id(13),slug:"core",name:"Core stability",exercises:[{...defaultBuilderSlot(plank),sets:2,targetDurationSeconds:45}]}]};
 return {previous,proposed,catalogue,profiles};
}
