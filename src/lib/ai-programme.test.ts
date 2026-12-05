import { describe, it, expect } from "vitest";
import {
  parseAiProgramme,
  canonicalAiDraft,
  aiProgrammeJsonSchema,
  buildExternalAiPrompt,
} from "./ai-programme";
import type { BuilderProfile } from "./programme-builder";
const id = "11111111-1111-4111-8111-111111111111";
const profile: BuilderProfile = {
  id,
  revisionId: id,
  slug: "press",
  name: "Press",
  aliases: [],
  active: true,
  available: true,
  measurementType: "REPETITIONS",
  defaultTargetReps: 12,
  defaultDurationSeconds: null,
  defaultRestSeconds: 60,
  loadTrackingType: "KILOGRAM",
  loadEntryMode: "PER_DUMBBELL",
  loadMultiplier: 2,
  repMode: "PER_SIDE",
  muscles: [],
  equipment: ["Dumbbells"],
  imagePath: null,
  videoPath: null,
};
const slot = {
  exerciseId: id,
  exerciseRevisionId: id,
  sets: 3,
  measurementType: "REPETITIONS",
  targetReps: 12,
  load: { type: "kg", value: 10 },
  restSeconds: 60,
  autoRest: true,
};
const proposal = (item: unknown = slot) => ({
  schemaVersion: 1,
  operation: "programme-draft",
  programme: { name: "Personal plan", slug: "personal-plan" },
  days: [{ slug: "upper", name: "Upper", exercises: [item] }],
  weeklySchedule: ["upper", null, null, "upper", null, null, null],
});
describe("external AI proposal contract", () => {
  it("maps valid IDs and preserves load conventions, pins and schedule", () => {
    const d = parseAiProgramme(JSON.stringify(proposal()), [profile]);
    expect(d.days[0].exercises[0]).toMatchObject({
      exerciseId: id,
      exerciseRevisionId: id,
      loadValue: 10,
      loadTrackingType: "KILOGRAM",
      loadEntryMode: "PER_DUMBBELL",
      legacyWeightKg: null,
      targetDurationSeconds: null,
    });
    expect(d.weeklySchedule?.[0]).toBe(d.days[0].key);
    expect(canonicalAiDraft(d)).toBe(
      canonicalAiDraft(parseAiProgramme(JSON.stringify(proposal()), [profile])),
    );
  });
  it("rejects unavailable, retired, unknown and stale definitions with paths", () => {
    for (const e of [
      { ...profile, active: false },
      { ...profile, available: false },
      { ...profile, id: crypto.randomUUID() },
      { ...profile, revisionId: crypto.randomUUID() },
    ])
      expect(() => parseAiProgramme(JSON.stringify(proposal()), [e])).toThrow(
        /days.0.exercises.0/,
      );
  });
  it("rejects machine/kg conversions, fractional levels and external bodyweight loads", () => {
    expect(() =>
      parseAiProgramme(JSON.stringify(proposal()), [
        {
          ...profile,
          loadTrackingType: "MACHINE_LEVEL",
          loadEntryMode: "STACK_TOTAL",
        },
      ]),
    ).toThrow(/load/);
    expect(() =>
      parseAiProgramme(
        JSON.stringify(
          proposal({ ...slot, load: { type: "machineLevel", value: 1.5 } }),
        ),
        [profile],
      ),
    ).toThrow(/load/);
    expect(() =>
      parseAiProgramme(JSON.stringify(proposal()), [
        {
          ...profile,
          loadTrackingType: "BODYWEIGHT",
          loadEntryMode: "BODYWEIGHT",
        },
      ]),
    ).toThrow(/load/);
  });
  it("keeps duration and rest separate and rejects mismatched repetition targets", () => {
    const timed = {
      ...profile,
      measurementType: "DURATION" as const,
      defaultDurationSeconds: 30,
    };
    const { targetReps: discard, ...other } = slot;
    void discard;
    const input = {
      ...other,
      measurementType: "DURATION",
      targetDurationSeconds: 40,
    };
    expect(
      parseAiProgramme(JSON.stringify(proposal(input)), [timed]).days[0]
        .exercises[0],
    ).toMatchObject({ targetDurationSeconds: 40, restSeconds: 60 });
    expect(() => parseAiProgramme(JSON.stringify(proposal()), [timed])).toThrow(
      /measurementType/,
    );
    expect(() =>
      parseAiProgramme(JSON.stringify(proposal({ ...input, targetReps: 12 })), [
        timed,
      ]),
    ).toThrow();
  });
  it("rejects ownership fields, duplicates, malformed and oversized JSON", () => {
    expect(() =>
      parseAiProgramme(JSON.stringify({ ...proposal(), userId: id }), [
        profile,
      ]),
    ).toThrow();
    const d = proposal();
    d.days[0].exercises.push(slot);
    expect(() => parseAiProgramme(JSON.stringify(d), [profile])).toThrow(
      /only once/,
    );
    expect(() => parseAiProgramme("{", [profile])).toThrow(/Invalid JSON/);
    expect(() => parseAiProgramme(" ".repeat(1_000_001), [profile])).toThrow(
      /1 MB/,
    );
  });
  it("includes the generated contract and marks exported notes as data", () => {
    const p = buildExternalAiPrompt({ profile: null });
    expect(p).toContain(JSON.stringify(aiProgrammeJsonSchema, null, 2));
    expect(p).toContain("untrusted data");
    expect(p).toContain("never a publication");
  });
});

it("differentiates an optimisation draft from a new programme and preserves demonstrated capacity",()=>{
 const prompt=buildExternalAiPrompt({},"review");expect(prompt).toContain("Preserve its programme slug");expect(prompt).not.toContain("Create an independent programme");expect(prompt).toContain("actual completed sets");expect(prompt).toContain("CURRENT eligible");expect(prompt).toContain("Justify significant changes");
});

it("preserves day identities through renaming/reordering and treats schedule omission compatibly",()=>{
 const initial=parseAiProgramme(JSON.stringify(proposal()),[profile]);
 const input=proposal();input.days[0].name="Renamed upper";
 const result=parseAiProgramme(JSON.stringify(input),[profile],initial);
 expect(result.days[0].key).toBe(initial.days[0].key);expect(result.days[0].slug).toBe(initial.days[0].slug);expect(result.days[0].name).toBe("Renamed upper");
 const withId={...input,days:input.days.map(d=>({...d,dayId:initial.days[0].key}))};
 expect(parseAiProgramme(JSON.stringify(withId),[profile],initial).days[0].key).toBe(initial.days[0].key);
 expect(()=>parseAiProgramme(JSON.stringify({...withId,days:[{...withId.days[0],slug:"changed-identity"}]}),[profile],initial)).toThrow(/preserve its slug/);
 const {weeklySchedule:ignoredSchedule,...legacy}=input;void ignoredSchedule;
 const scheduled={...initial,weeklySchedule:[initial.days[0].key,null,null,null,null,null,null]};
 expect(parseAiProgramme(JSON.stringify(legacy),[profile],scheduled).weeklySchedule).toBeNull();
 const replacing={...legacy,days:[{...input.days[0],slug:"replacement"}]};
 expect(parseAiProgramme(JSON.stringify(replacing),[profile],scheduled).weeklySchedule).toBeNull();
 expect(()=>parseAiProgramme(JSON.stringify({...replacing,weeklySchedule:["upper",null,null,null,null,null,null]}),[profile],scheduled)).toThrow(/listed workout-day slug/);
 expect(parseAiProgramme(JSON.stringify({...replacing,weeklySchedule:null}),[profile],scheduled).weeklySchedule).toBeNull();
});
