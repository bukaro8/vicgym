import { z } from "zod";
import { trainingGoals, trainingExperiences, limitationAreas } from "./onboarding";
const text = (max = 2000) => z.string().trim().max(max);
const identifiers = z.array(z.string().uuid()).max(500).refine(a => new Set(a).size === a.length, "Repeated selection");
export const coachingProfileSchema = z.object({
    goal: z.enum(trainingGoals).nullable(), trainingObjectives: text(), personalPriorities: text(), experience: z.enum(trainingExperiences).nullable(),
    trainingDaysPerWeek: z.number().int().min(1).max(7).nullable(), preferredTrainingDays: z.array(z.number().int().min(0).max(6)).max(7).refine(a => new Set(a).size === a.length, "Repeated preferred day"),
    sessionLengthMinutes: z.number().int().min(10).max(240).nullable(), trainingPreferences: text(),
    limitationsStatus: z.enum(["UNKNOWN", "NONE", "REPORTED"]), limitationAreas: z.array(z.enum(limitationAreas)).max(5), limitationsText: text(), exerciseRestrictions: text(), excludedExerciseIds: identifiers,
    equipmentRestricted: z.boolean(), availableEquipmentIds: identifiers, adminCoachingNotes: text(5000),
}).strict().superRefine((p, c) => {
    if (p.limitationsStatus === "REPORTED" && !p.limitationsText && !p.limitationAreas.length)
        c.addIssue({ code: "custom", path: ["limitationsText"], message: "Describe the reported limitation or select its area" });
    if (p.limitationsStatus === "NONE" && (p.limitationsText || p.limitationAreas.length))
        c.addIssue({ code: "custom", path: ["limitationsStatus"], message: "Clear limitation details before marking none reported" });
});
export type CoachingProfileInput = z.infer<typeof coachingProfileSchema>;
export type StoredCoachingProfile = {
    goal?: string | null;
    trainingObjectives?: string | null;
    personalPriorities?: string | null;
    experience?: string | null;
    trainingDaysPerWeek?: number | null;
    preferredTrainingDays?: number[];
    sessionLengthMinutes?: number | null;
    trainingPreferences?: string | null;
    hasLimitations?: boolean;
    limitationsText?: string | null;
    limitationAreas?: string[];
    limitationsConfirmed?: boolean;
    completedAt?: Date | string | null;
    coachingReviewedAt?: Date | string | null;
    exerciseRestrictions?: string | null;
    excludedExerciseIds?: string[];
    equipmentRestricted?: boolean;
    availableEquipmentIds?: string[];
    adminCoachingNotes?: string | null;
};
export function limitationsKnown(p: StoredCoachingProfile | null | undefined) { return !!p && (p.coachingReviewedAt ? !!p.limitationsConfirmed : !!p.completedAt || !!p.limitationsConfirmed); }
export function coachingProfileReadiness(p: StoredCoachingProfile | null | undefined) {
    const required: string[] = [];
    if (!p?.goal && !p?.trainingObjectives?.trim())
        required.push("Training objectives");
    if (!p?.experience)
        required.push("Experience level");
    if (!p?.trainingDaysPerWeek)
        required.push("Training frequency");
    if (!p?.sessionLengthMinutes)
        required.push("Session duration");
    if (!limitationsKnown(p))
        required.push("Physical limitations: confirm none or record details");
    const optional: string[] = [];
    if (!p?.trainingPreferences?.trim())
        optional.push("Training preferences");
    if (!p?.personalPriorities?.trim())
        optional.push("Training priorities");
    return { readyForGeneration: required.length === 0, requiredMissing: required, otherMissing: optional };
}
export function permitsCoachingExercise(p: StoredCoachingProfile | null | undefined, id: string, equipmentIds: string[]) { return !p?.excludedExerciseIds?.includes(id) && (!p?.equipmentRestricted || equipmentIds.every(e => p.availableEquipmentIds?.includes(e))); }
export const emptyCoachingProfile: CoachingProfileInput = { goal: null, trainingObjectives: "", personalPriorities: "", experience: null, trainingDaysPerWeek: null, preferredTrainingDays: [], sessionLengthMinutes: null, trainingPreferences: "", limitationsStatus: "UNKNOWN", limitationAreas: [], limitationsText: "", exerciseRestrictions: "", excludedExerciseIds: [], equipmentRestricted: false, availableEquipmentIds: [], adminCoachingNotes: "" };
