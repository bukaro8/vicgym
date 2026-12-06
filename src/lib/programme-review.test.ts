import {describe,it,expect} from "vitest";
import {programmeReviewFixture} from "@/test/programme-review-fixture";
import {buildVisualProgrammeReview} from "./programme-review";
describe("structured visual programme review",()=>{
 it("keeps pinned before values and separates replacements, parameter edits, unchanged slots and day changes",()=>{
  const f=programmeReviewFixture(),snapshot=JSON.stringify(f),v=buildVisualProgrammeReview(f.previous,f.proposed,f.catalogue,f.profiles);
  expect(v.days[0].kind).toBe("renamed");expect(v.days[0].previousName).toBe("Upper");
  expect(v.days[0].changes.map(c=>c.kind)).toEqual(["replaced","modified","unchanged"]);
  expect(v.days[0].changes[0].before?.name).toBe("Original press");expect(v.days[0].changes[0].after?.name).toBe("Chest fly");
  expect(v.days[0].changes[1].changedFields).toEqual(["Sets","Rest"]);
  expect(v.days.find(d=>d.name==="Old lower day")?.kind).toBe("removed");expect(v.days.find(d=>d.name==="Core stability")?.kind).toBe("added");
  expect(JSON.stringify(f)).toBe(snapshot);
 });
 it("uses schedule frequency for weekly muscle exposures while keeping plan totals distinct",()=>{
  const f=programmeReviewFixture(),v=buildVisualProgrammeReview(f.previous,f.proposed,f.catalogue,f.profiles);
  expect(v).toMatchObject({exerciseCount:4,workingSets:12,scheduledWorkingSets:22,trainingFrequency:3,scheduleChanged:true});
  expect(v.analysis.muscles.find(m=>m.name==="Back")?.primarySets).toBe(8);
  expect(v.days[1].changes[0].after?.fields.find(f=>f.label==="Target")?.value).toBe("45 seconds");
  const rotation=buildVisualProgrammeReview(null,{...f.proposed,weeklySchedule:null},f.catalogue,f.profiles);
  expect(rotation.trainingFrequency).toBeNull();expect(rotation.scheduledWorkingSets).toBeNull();expect(rotation.analysis.basis).toBe("One complete rotation");
 });
 it("does not invent replacement intent for ambiguous swaps or unrelated muscles",()=>{
  const f=programmeReviewFixture();f.proposed.days[0].exercises[0]=f.proposed.days[1].exercises[0];
  const changes=buildVisualProgrammeReview(f.previous,f.proposed,f.catalogue,f.profiles).days[0].changes;
  expect(changes.some(c=>c.kind==="replaced")).toBe(false);expect(changes.filter(c=>["added","removed"].includes(c.kind))).toHaveLength(2);
 });
 it("keeps definition updates and reordering visible without fabricating prescription changes",()=>{
  const f=programmeReviewFixture();const next={...f.previous,days:[{...f.previous.days[0],exercises:[f.previous.days[0].exercises[2],{...f.previous.days[0].exercises[0],exerciseRevisionId:f.catalogue[0].revisionId},f.previous.days[0].exercises[1]]}]};
  const changes=buildVisualProgrammeReview(f.previous,next,f.catalogue,f.profiles).days[0].changes;
  expect(changes[0].kind).toBe("reordered");expect(changes[1].definitionChanged).toBe(true);expect(changes[1].kind).toBe("modified");
 });
});
