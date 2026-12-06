import {render,screen,fireEvent,within} from "@testing-library/react";
import {beforeEach,it,expect,vi} from "vitest";
import {programmeReviewFixture} from "@/test/programme-review-fixture";
import {programmePublicationDetails} from "@/lib/programme-changes";
import {ProgrammePublicationDetails} from "./programme-publication-details";
const media=vi.hoisted(()=>vi.fn());
vi.mock("./exercise-media-viewer",()=>({ExerciseMediaViewer:(props:unknown)=>{media(props);return <div>Existing inline media viewer</div>;}}));
beforeEach(()=>vi.clearAllMocks());
function setup(){const f=programmeReviewFixture(),details=programmePublicationDetails(f.previous,f.proposed,Object.fromEntries(f.catalogue.map(p=>[p.id,p.name])),f);render(<ProgrammePublicationDetails details={details} versionNumber={4}/>);return f;}
it("shows a visual overview, before/after prescriptions and pinned names with identifiers hidden",()=>{
 const f=setup();expect(screen.getByRole("heading",{name:"Strength and balance"})).toBeInTheDocument();expect(screen.getByText(/Proposed programme · Version 4/)).toBeInTheDocument();expect(screen.getByText("3 sessions / week")).toBeInTheDocument();
 expect(screen.getByRole("region",{name:"Muscle distribution"})).toHaveTextContent("Weekly muscle distribution");
 const replacement=screen.getByRole("article",{name:"Replacement exercise: Chest fly"});expect(within(replacement).getByText("Original press")).toBeInTheDocument();expect(within(replacement).getByText("Chest fly")).toBeInTheDocument();expect(within(replacement).getByText(/Previous · exercise 1/)).toBeInTheDocument();
 const advanced=screen.getByText("Advanced: identifiers and complete change record").closest("details")!;expect(advanced).not.toHaveAttribute("open");expect(advanced.querySelector("pre")).not.toBeVisible();expect(advanced).toHaveTextContent(f.catalogue[0].id);
 expect(media).not.toHaveBeenCalled();expect(screen.getAllByRole("img").length).toBeGreaterThan(0);
});
it("filters unchanged exercises, switches days with keyboard and previews removed days",()=>{
 setup();expect(screen.getByRole("article",{name:"Unchanged exercise: Biceps curl"})).toBeInTheDocument();fireEvent.click(screen.getByLabelText("Show only modified exercises"));expect(screen.queryByRole("article",{name:"Unchanged exercise: Biceps curl"})).not.toBeInTheDocument();
 const upper=screen.getByRole("tab",{name:/Upper strength/});fireEvent.keyDown(upper,{key:"ArrowRight"});expect(screen.getByRole("tab",{name:/Core stability/})).toHaveAttribute("aria-selected","true");expect(screen.getByRole("tabpanel")).toHaveTextContent("45 seconds");
 fireEvent.click(screen.getByRole("tab",{name:/Old lower day/}));expect(screen.getByRole("tabpanel")).toHaveTextContent("Historical workouts remain unchanged");expect(screen.getByRole("article",{name:"Removed exercise: Plank"})).toBeInTheDocument();
});
it("mounts the existing media viewer only on request and unmounts it on a tab change",()=>{
 setup();fireEvent.click(screen.getAllByRole("button",{name:"Preview movement"})[0]);expect(screen.getByText("Existing inline media viewer")).toBeInTheDocument();expect(media).toHaveBeenCalledWith(expect.objectContaining({active:true,preferenceControl:false}));
 fireEvent.click(screen.getByRole("tab",{name:/Core stability/}));expect(screen.queryByText("Existing inline media viewer")).not.toBeInTheDocument();
});
