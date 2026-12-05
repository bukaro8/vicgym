import { type PrismaClient, Prisma } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import { coachingProfileSchema, type CoachingProfileInput, emptyCoachingProfile, limitationsKnown, coachingProfileReadiness } from "@/lib/coaching-profile";
import { LibraryConflict } from "./exercise-library";
export async function getCoachingProfile(db: PrismaClient, actor: AuthenticatedUser, userId: string) {
    assertAdminUser(actor);
    const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user || user.role !== "USER")
        throw new LibraryConflict("Trainee not found");
    const p = await db.onboardingProfile.findUnique({ where: { userId } });
    const value: CoachingProfileInput = p ? { goal: p.goal, trainingObjectives: p.trainingObjectives ?? "", personalPriorities: p.personalPriorities ?? "", experience: p.experience, trainingDaysPerWeek: p.trainingDaysPerWeek, preferredTrainingDays: p.preferredTrainingDays, sessionLengthMinutes: p.sessionLengthMinutes, trainingPreferences: p.trainingPreferences ?? "", limitationsStatus: limitationsKnown(p) ? p.hasLimitations ? "REPORTED" : "NONE" : "UNKNOWN", limitationAreas: p.limitationAreas, limitationsText: p.limitationsText ?? "", exerciseRestrictions: p.exerciseRestrictions ?? "", excludedExerciseIds: p.excludedExerciseIds, equipmentRestricted: p.equipmentRestricted, availableEquipmentIds: p.availableEquipmentIds, adminCoachingNotes: p.adminCoachingNotes ?? "" } : { ...emptyCoachingProfile };
    return { value, updatedAt: p?.updatedAt.toISOString() ?? null, readiness: coachingProfileReadiness(p) };
}
export async function saveCoachingProfile(db: PrismaClient, actor: AuthenticatedUser, userId: string, raw: unknown, expectedUpdatedAt: string | null) {
    assertAdminUser(actor);
    const input = coachingProfileSchema.parse(raw);
    return db.$transaction(async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
        if (!user || user.role !== "USER")
            throw new LibraryConflict("Trainee not found");
        const existing = await tx.onboardingProfile.findUnique({ where: { userId } });
        if ((existing?.updatedAt.toISOString() ?? null) !== expectedUpdatedAt)
            throw new LibraryConflict("Coaching profile changed. Reload before saving.");
        if (await tx.equipment.count({ where: { id: { in: input.availableEquipmentIds } } }) !== input.availableEquipmentIds.length)
            throw new LibraryConflict("An equipment selection no longer exists");
        if (await tx.exercise.count({ where: { id: { in: input.excludedExerciseIds } } }) !== input.excludedExerciseIds.length)
            throw new LibraryConflict("An excluded exercise no longer exists");
        const { limitationsStatus, ...fields } = input;
        const data = { ...fields, hasLimitations: limitationsStatus === "UNKNOWN" ? existing?.hasLimitations ?? false : limitationsStatus === "REPORTED", limitationsConfirmed: limitationsStatus !== "UNKNOWN", limitationReviewRequired: limitationsStatus !== "NONE", coachingReviewedAt: new Date(), coachingUpdatedById: actor.id };
        const saved = await tx.onboardingProfile.upsert({ where: { userId }, create: { userId, path: "FULLY_PERSONALISED", ...data }, update: data });
        return { updatedAt: saved.updatedAt.toISOString(), readiness: coachingProfileReadiness(saved) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
