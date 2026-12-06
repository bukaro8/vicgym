import {render,screen} from "@testing-library/react";
import {it,expect,vi} from "vitest";
const history=vi.hoisted(()=>vi.fn());
vi.mock("@/server/progress",()=>({getExerciseHistory:history}));
vi.mock("@/lib/prisma",()=>({getPrisma:()=>({})}));
vi.mock("@/server/auth",()=>({requireCurrentUser:async()=>({id:"user",role:"USER"})}));
vi.mock("@/components/app-shell",()=>({AppShell:({children}:{children:React.ReactNode})=><>{children}</>}));
import Page from "./page";
it("keeps selector-level history visible before any compatible added-kilogram session exists",async()=>{
 history.mockResolvedValue({exercise:{name:"Lat Pulldown",slug:"lat-pulldown",loadTrackingType:"KILOGRAM",loadEntryMode:"ADDITIONAL_WEIGHT",measurementType:"REPETITIONS",muscles:[],media:[],equipment:null},current:null,previous:null,highestLoadValue:null,highestVolumeKgReps:null,comparableHistory:[],history:[{date:"2026-12-05",dateLabel:"5 Dec 2026",completedSets:1,reps:[12],totalReps:12,loadTrackingType:"MACHINE_LEVEL",loadEntryMode:"STACK_TOTAL",highestLoadValue:12,volumeKgReps:null,isAdHoc:false}]});
 render(await Page({params:Promise.resolve({slug:"lat-pulldown"})}));
 expect(screen.getByRole("heading",{name:"Historical sessions"})).toBeInTheDocument();expect(screen.getByText("L12 highest set")).toBeInTheDocument();expect(screen.getByText("No compatible completed history yet")).toBeInTheDocument();expect(screen.queryByText(/12kg/)).not.toBeInTheDocument();
});
