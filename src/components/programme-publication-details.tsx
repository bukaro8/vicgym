import type { ProgrammePublicationDetails as Details } from "@/lib/programme-changes";
export function ProgrammePublicationDetails({details}:{details?:Details}){
 if(!details)return null;
 return <div className="space-y-4">
 <div><h3 className="font-semibold">All proposed changes</h3>{details.changes.length?<ul className="mt-2 space-y-2 break-words text-sm">{details.changes.map((change,i)=><li className="rounded-xl border p-3" key={i}>{change}</li>)}</ul>:<p className="text-sm">No structural or prescription changes.</p>}</div>
 <div className="rounded-xl border p-3"><h3 className="font-semibold">Proposed programme: {details.programme.name}</h3><p className="mt-1 text-xs text-muted-foreground">Identity: {details.programme.slug}</p><p className="mt-2 whitespace-pre-wrap text-sm">{details.programme.notes||"No programme notes"}</p><p className="mt-2 text-sm">Weekly schedule (Mon–Sun): {details.programme.weeklySchedule?.map(d=>d??"Recovery").join(" · ")??"Unscheduled rotation"}</p></div>
 {details.programme.days.map((day,i)=><div className="rounded-xl border p-3" key={day.slug}><h4 className="font-semibold">{i+1}. {day.name} [{day.slug}]</h4><ol className="mt-2 space-y-2 break-words text-sm">{day.exercises.map((e,j)=><li key={j}>{j+1}. {e}</li>)}</ol></div>)}
 </div>;
}
