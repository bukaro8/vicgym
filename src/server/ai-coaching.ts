import { readTrainingSettings } from "@/lib/training-config";
import { memberPreferences } from "./member-preferences";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import { aiProgrammeJsonSchema, buildExternalAiPrompt, parseAiProgramme, canonicalAiDraft, } from "@/lib/ai-programme";
import { builderDocumentSchema, type BuilderDocument, } from "@/lib/programme-builder";
import { builderCatalogue, versionDocument } from "./programme-builder";
import { getActiveProgramme } from "./active-programme";
import { revisionMuscles } from "@/lib/exercise-revisions";
import { LibraryConflict } from "./exercise-library";
import { coachingProfileReadiness, limitationsKnown, permitsCoachingExercise, type StoredCoachingProfile } from "@/lib/coaching-profile";
import { coachingWorkoutDuration } from "@/lib/coaching-duration";
import { coachAssessmentGuidance } from "./coach-review-guidance";
import { getWeeklyReview } from "./weekly-review";
export type CoachingMode = "create" | "review";
export type CoachingRequest = {
    mode?: CoachingMode;
    baseVersionId?: string | null;
};
function eligibleCatalogue(data: Awaited<ReturnType<typeof builderCatalogue>>, profile: StoredCoachingProfile | null) {
    return data.catalogue.filter(e => {
        const row = data.rows.find(r => r.id === e.id);
        return permitsCoachingExercise(profile, e.id, [...new Set([...(row?.requiredEquipment ?? []).map(r => r.equipmentId), ...(row?.equipmentId ? [row.equipmentId] : [])])]);
    });
}
type Db = PrismaClient | Prisma.TransactionClient;
async function target(db: Db, actor: AuthenticatedUser, userId: string) {
    assertAdminUser(actor);
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, status: true },
    });
    if (!user || user.role !== "USER" || user.status !== "ACTIVE")
        throw new LibraryConflict("Select an active trainee account.");
    return user;
}
export async function exportAiCoachingContext(db: PrismaClient, actor: AuthenticatedUser, userId: string, mode: CoachingMode = "create") {
    await target(db, actor, userId);
    const [profile, program, history, equipment, data, programmes] = await Promise.all([
        db.onboardingProfile.findUnique({ where: { userId } }),
        getActiveProgramme(db, userId),
        db.workoutSession.findMany({
            where: { userId, status: "COMPLETED", completedAt: { not: null } },
            orderBy: { completedAt: "desc" },
            take: 12,
            include: {
                exerciseSessions: {
                    orderBy: { position: "asc" },
                    include: {
                        exerciseRevision: true,
                        setLogs: {
                            where: { completedAt: { not: null } },
                            orderBy: { setNumber: "asc" },
                            take: 20,
                        },
                    },
                },
            },
        }),
        db.equipment.findMany({
            where: { available: true },
            select: { id: true, slug: true, name: true, type: true },
            orderBy: { name: "asc" },
        }),
        builderCatalogue(db),
        db.workoutProgram.findMany({
            where: { userId },
            select: { slug: true, name: true, status: true, isDemo: true },
        }),
    ]);
    const { preferences, excluded } = await memberPreferences(db, userId);
    const training = await db.appSettings.findUnique({where:{userId},select:{trainingSettings:true}});
    const readiness = coachingProfileReadiness(profile);
    if (mode === "review" && !program?.activeVersion)
        throw new LibraryConflict("Assign an active programme before reviewing it.");
    const weeklyReview = mode === "review" ? await getWeeklyReview(db, userId, undefined, { includeCatalogue: false, includeImportInstructions: false }) : null;
    const trainingSettings = readTrainingSettings(training?.trainingSettings);
    const context = {
        mode,
        memberExercisePreferences: preferences,
        exerciseGuidance: trainingSettings.guidance,
        progressionSettings: {
            objective: trainingSettings.objective,
            loadIncreaseExposures: trainingSettings.loadIncreaseExposures,
            maxKgStepPercent: trainingSettings.maxKgStepPercent,
            exercises: trainingSettings.exercises,
        },
        profileReadiness: readiness,
        profileSource: profile ? "stored onboarding/coaching profile" : "missing profile row; no personal data inferred",
        weeklyReview,
        coachingGuidance: coachAssessmentGuidance,
        capacityBaseline: { scope: "Latest 12 completed workouts, not a complete calendar window; do not infer weekly frequency from this sample alone", completedSessions: history.length, completedSets: history.reduce((n, w) => n + w.exerciseSessions.reduce((a, e) => a + e.setLogs.length, 0), 0), preferredFrequency: profile?.trainingDaysPerWeek ?? null, sessionDurationMinutes: profile?.sessionLengthMinutes ?? null },
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        subject: "selected-trainee",
        profile: {
            trainingObjectives: profile?.trainingObjectives ?? null,
            preferredTrainingDays: profile?.preferredTrainingDays ?? [],
            exerciseRestrictions: profile?.exerciseRestrictions ?? null,
            excludedExerciseIds: [...new Set([...(profile?.excludedExerciseIds ?? []), ...excluded])],
            equipmentScope: profile?.equipmentRestricted ? "selected equipment only" : "available gym equipment (inherited default)",
            availableEquipmentIds: profile?.equipmentRestricted ? profile.availableEquipmentIds : equipment.map(e => e.id),
            adminCoachingNotes: profile?.adminCoachingNotes ?? null,
            limitationsConfirmed: limitationsKnown(profile),
            goal: profile?.goal ?? null,
            experience: profile?.experience ?? null,
            trainingDaysPerWeek: profile?.trainingDaysPerWeek ?? null,
            sessionLengthMinutes: profile?.sessionLengthMinutes ?? null,
            trainingPreferences: profile?.trainingPreferences ?? null,
            cardioPreference: profile?.cardioPreference ?? null,
            age: profile?.age ?? null,
            heightCm: profile?.heightCm ?? null,
            weightKg: profile?.weightKg == null ? null : Number(profile.weightKg),
            outsideGymActivity: profile?.outsideGymActivity ?? null,
            averageDailySteps: profile?.averageDailySteps ?? null,
            hasLimitations: limitationsKnown(profile) ? profile?.hasLimitations ?? null : null,
            limitationAreas: profile?.limitationAreas ?? null,
            limitationsText: profile?.limitationsText ?? null,
            limitationReviewRequired: profile?.limitationReviewRequired ?? null,
            personalPriorities: profile?.personalPriorities ?? null,
            additionalNotes: profile?.additionalNotes ?? null,
        },
        availableEquipment: equipment.filter(e => !profile?.equipmentRestricted || profile.availableEquipmentIds.includes(e.id)),
        existingProgrammes: programmes,
        currentProgramme: program?.activeVersion
            ? {
                name: program.activeVersion.nameSnapshot??program.name,
                slug: program.slug,
                version: program.activeVersion.versionNumber,
                baseVersionId: program.activeVersion.id,
                notes: program.activeVersion.notes,
                weeklySchedule: program.activeVersion.weeklySchedule,
                days: program.activeVersion.days.map((d) => ({
                    dayId:d.id,
                    slug: d.slug,
                    name: d.name,
                    exercises: d.workoutExercises.map((e) => ({
                        exerciseId: e.exerciseId,
                        exerciseRevisionId: e.exerciseRevisionId,
                        name: (e.exerciseRevision?.snapshot as {
                            name?: string;
                        })?.name ??
                            e.exercise.name,
                        sets: e.sets,
                        measurementType: e.measurementType,
                        targetReps: e.measurementType === "REPETITIONS" ? e.targetReps : null,
                        targetDurationSeconds: e.targetDurationSeconds,
                        loadTrackingType: e.loadTrackingTypeSnapshot,
                        loadEntryMode: e.loadEntryModeSnapshot,
                        plannedLoadValue: e.plannedLoadValue === null ? null : Number(e.plannedLoadValue),
                        legacyWeightKg: e.plannedWeightKg === null ? null : Number(e.plannedWeightKg),
                        restSeconds: e.restSeconds,
                        targetRpe: e.targetRpe,
                        progressionTarget: e.progressionTarget,
                        coachingNotes: e.coachingNotes,
                    })),
                })),
            }
            : null,
        historyScope: "Latest 12 completed server-synchronised workouts; at most 20 completed sets per exercise. Unfinished workouts and pending device mutations are excluded. Legacy null load conventions are unknown; do not reinterpret them.",
        performanceHistory: history.map((w) => ({
            date: w.completedAt?.toISOString(),
            workout: w.workoutDayNameSnapshot,
            sessionDuration: coachingWorkoutDuration(w),
            exercises: w.exerciseSessions.map((e) => ({
                exerciseId: e.exerciseId,
                exerciseRevisionId: e.exerciseRevisionId,
                name: e.exerciseNameSnapshot,
                measurementType: e.measurementType,
                loadTrackingType: e.loadTrackingTypeSnapshot,
                loadEntryMode: e.loadEntryModeSnapshot,
                loadMultiplier: e.loadMultiplierSnapshot === null
                    ? null
                    : Number(e.loadMultiplierSnapshot),
                muscles: revisionMuscles(e.exerciseRevision, []),
                targetRpe: e.targetRpe,
                coachingNotes: e.coachingNotes,
                sets: e.setLogs.map((s) => ({
                    reps: s.actualReps,
                    durationSeconds: s.actualDurationSeconds,
                    loadValue: s.loadValue === null ? null : Number(s.loadValue),
                    legacyWeightKg: s.weightKg === null ? null : Number(s.weightKg),
                    effort: s.effort,
                    notes: s.notes,
                })),
            })),
        })),
        catalogue: eligibleCatalogue(data, profile).filter(e => !excluded.includes(e.id))
            .filter((e) => e.active && e.available && e.revisionId)
            .map((e) => ({
            ...e,
            exerciseId: e.id,
            exerciseRevisionId: e.revisionId,
            instructions: data.rows.find((r) => r.id === e.id)?.instructions ?? null,
            techniqueGuidance: data.rows.find((r) => r.id === e.id)?.techniqueGuidance ?? null,
            imagePath: undefined,
            videoPath: undefined,
        })),
    };
    return {
        context: { ...context, outputSchema: aiProgrammeJsonSchema },
        readiness,
        baseVersionId: mode === "review" ? program?.activeVersion?.id ?? null : null,
        prompt: readiness.readyForGeneration ? buildExternalAiPrompt(context, mode) : "Complete the required coaching profile information before generating a programme: " + readiness.requiredMissing.join("; "),
    };
}
export async function validateAiCoachingProgramme(db: Db, actor: AuthenticatedUser, userId: string, raw: string, options: CoachingRequest = {}) {
    await target(db, actor, userId);
    const [data, profile] = await Promise.all([builderCatalogue(db), db.onboardingProfile.findUnique({ where: { userId } })]);
    const readiness = coachingProfileReadiness(profile);
    if (!readiness.readyForGeneration)
        throw new LibraryConflict("Complete the coaching profile before importing: " + readiness.requiredMissing.join("; "));
    const active=options.mode==="review"?await reviewBase(db,userId,options.baseVersionId):null;
    const { excluded } = await memberPreferences(db, userId);
    const document = parseAiProgramme(raw, eligibleCatalogue(data, profile).filter(e => !excluded.includes(e.id)),active?.activeVersion?versionDocument(active.activeVersion,active.activeVersion.nameSnapshot??active.name,active.slug):undefined);
    if (options.mode === "review") {
        if (document.slug !== active!.slug)
            throw new LibraryConflict("programme.slug: preserve the current programme slug for a review: " + active!.slug);
        return document;
    }
    if (await db.workoutProgram.findUnique({
        where: { userId_slug: { userId, slug: document.slug } },
        select: { id: true },
    }))
        throw new LibraryConflict("programme.slug: this trainee already has a programme with that slug. Choose a new slug to preserve the existing programme.");
    return document;
}
async function reviewBase(db: Db, userId: string, expected?: string | null) {
    const active = await getActiveProgramme(db, userId);
    if (!active?.activeVersion || !expected || expected !== active.activeVersion.id)
        throw new LibraryConflict("The active programme changed or review context is missing. Export fresh review context.");
    const latest = await db.programVersion.findFirst({ where: { programId: active.id }, orderBy: { versionNumber: "desc" }, select: { id: true } });
    if (latest?.id !== expected)
        throw new LibraryConflict("A newer programme version is awaiting activation. Review that version in the programme builder first.");
    return active;
}
export async function importAiCoachingDraft(db: PrismaClient, actor: AuthenticatedUser, userId: string, raw: string, options: CoachingRequest = {}) {
    assertAdminUser(actor);
    return db.$transaction(async (tx) => {
        const document = await validateAiCoachingProgramme(tx, actor, userId, raw, options);
        const active = options.mode === "review" ? await reviewBase(tx, userId, options.baseVersionId) : null;
        await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtextextended(${`ai-draft:${actor.id}:${userId}:${document.slug}`},0))`;
        const candidates = await tx.programmeDraft.findMany({
            where: {
                authorId: actor.id,
                traineeId: userId,
                archivedAt: null,
                publishedAt: null,
                programId: active?.id ?? null,
                baseVersionId: active?.activeVersionId ?? null,
                document: { path: ["slug"], equals: document.slug },
            },
        });
        const identical = candidates.find((d) => {
            const parsed = builderDocumentSchema.safeParse(d.document);
            return (parsed.success &&
                canonicalAiDraft(parsed.data) === canonicalAiDraft(document));
        });
        if (identical)
            return { draftId: identical.id, revision:identical.revision, reused: true };
        const draft = await tx.programmeDraft.create({
            data: {
                authorId: actor.id,
                traineeId: userId,
                activate: false,
                programId: active?.id ?? null,
                baseVersionId: active?.activeVersionId ?? null,
                sourceVersionId: active?.activeVersionId ?? null,
                document: document as unknown as Prisma.InputJsonValue,
            },
        });
        return { draftId: draft.id, revision:draft.revision, reused: false };
    }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 30000,
    });
}
export function aiDraftSummary(document: BuilderDocument) {
    return {
        name: document.name,
        days: document.days.map((d) => ({
            name: d.name,
            exercises: d.exercises.length,
        })),
        exerciseCount: document.days.reduce((n, d) => n + d.exercises.length, 0),
    };
}
