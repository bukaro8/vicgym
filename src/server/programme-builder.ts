import { memberPreferences } from "./member-preferences";
import {programmePublicationDetails} from "@/lib/programme-changes";
import { permitsCoachingExercise } from "@/lib/coaching-profile";
import { randomUUID, createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import {
  builderDocumentSchema,
  newBuilderDocument,
  analyseProgramme,
  type BuilderDocument,
  type BuilderProfile,
  type BuilderSlot,
} from "@/lib/programme-builder";
import {
  getExercisePrimaryMedia,
  getExerciseVideoMedia,
} from "@/lib/exercise-media";
import { LibraryConflict } from "./exercise-library";
import { setActiveProgramme } from "./active-programme";

type Db = PrismaClient | Prisma.TransactionClient;
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const versionInclude = {
  days: {
    orderBy: { rotationOrder: "asc" },
    include: {
      workoutExercises: {
        orderBy: { position: "asc" },
        include: { exercise: true },
      },
    },
  },
} satisfies Prisma.ProgramVersionInclude;
type FullVersion = Prisma.ProgramVersionGetPayload<{
  include: typeof versionInclude;
}>;
const exerciseInclude = {
  muscles: { include: { muscle: true } },
  requiredEquipment: { include: { equipment: true } },
  equipment: { include: { media: true } },
  media: { orderBy: { sortOrder: "asc" } },
} satisfies Prisma.ExerciseInclude;
type FullExercise = Prisma.ExerciseGetPayload<{
  include: typeof exerciseInclude;
}>;
type Snapshot = {
  name?: string;
  aliases?: string[];
  measurementType?: "REPETITIONS" | "DURATION";
  defaultTargetReps?: number;
  defaultDurationSeconds?: number | null;
  defaultRestSeconds?: number;
  loadTrackingType?: BuilderProfile["loadTrackingType"];
  loadEntryMode?: BuilderProfile["loadEntryMode"];
  loadMultiplier?: number;
  repMode?: string;
  muscles?: Array<{
    role: string;
    muscle: { id?: string; slug: string; name: string };
  }>;
  equipment?: Array<{ name: string }>;
};
function profile(
  row: FullExercise,
  groups: Map<string, string>,
  revision?: { id: string; snapshot: Prisma.JsonValue },
): BuilderProfile {
  const s = (revision?.snapshot ?? {}) as Snapshot;
  return {
    id: row.id,
    revisionId: revision?.id ?? row.currentRevisionId,
    slug: row.slug,
    name: s.name ?? row.name,
    aliases: s.aliases ?? row.aliases,
    active: row.active && !row.deletedAt && !row.mergedIntoId,
    available:
      (!row.equipment || row.equipment.available) &&
      row.requiredEquipment.every((r) => r.equipment.available),
    measurementType: s.measurementType ?? row.measurementType,
    defaultTargetReps: s.defaultTargetReps ?? row.defaultTargetReps,
    defaultDurationSeconds: revision
      ? (s.defaultDurationSeconds ?? null)
      : row.defaultDurationSeconds,
    defaultRestSeconds: s.defaultRestSeconds ?? row.defaultRestSeconds,
    loadTrackingType: s.loadTrackingType ?? row.loadTrackingType,
    loadEntryMode: s.loadEntryMode ?? row.loadEntryMode,
    loadMultiplier: Number(s.loadMultiplier ?? row.loadMultiplier),
    repMode: s.repMode ?? row.repMode,
    muscles: revision
      ? (s.muscles ?? []).map((m) => ({
          slug: m.muscle.slug,
          name: m.muscle.name,
          groupName: groups.get(m.muscle.slug) ?? "Other",
          role: m.role,
        }))
      : row.muscles.map((m) => ({
          slug: m.muscle.slug,
          name: m.muscle.name,
          groupName: m.muscle.groupName ?? "Other",
          role: m.role,
        })),
    equipment: revision
      ? (s.equipment ?? []).map((e) => e.name)
      : row.requiredEquipment.map((r) => r.equipment.name),
    imagePath: getExercisePrimaryMedia(row)?.storagePath ?? null,
    videoPath: getExerciseVideoMedia(row)?.storagePath ?? null,
  };
}
export async function builderCatalogue(db: Db, document?: BuilderDocument) {
  const [rows, muscles, revisions] = await Promise.all([
    db.exercise.findMany({
      where: {
        OR: [
          { deletedAt: null },
          ...(document
            ? [
                {
                  id: {
                    in: document.days.flatMap((d) =>
                      d.exercises.map((e) => e.exerciseId),
                    ),
                  },
                },
              ]
            : []),
        ],
      },
      orderBy: { name: "asc" },
      include: exerciseInclude,
    }),
    db.muscle.findMany({ select: { slug: true, groupName: true } }),
    db.exerciseRevision.findMany({
      where: {
        id: {
          in:
            document?.days.flatMap((d) =>
              d.exercises.flatMap((e) =>
                e.exerciseRevisionId ? [e.exerciseRevisionId] : [],
              ),
            ) ?? [],
        },
      },
    }),
  ]);
  const groups = new Map(muscles.map((m) => [m.slug, m.groupName ?? "Other"]));
  const byId = new Map(rows.map((e) => [e.id, e]));
  return {
    catalogue: rows.map((e) => profile(e, groups)),
    profiles: Object.fromEntries(
      revisions.flatMap((r) => {
        const e = byId.get(r.exerciseId);
        return e ? [[r.id, profile(e, groups, r)]] : [];
      }),
    ),
    rows,
    revisions,
  };
}
export function versionDocument(
  version: FullVersion,
  name: string,
  slug: string,
): BuilderDocument {
  const days = version.days.map((d) => ({
    key: d.id,
    slug: d.slug,
    name: d.name,
    exercises: d.workoutExercises.map((e) => ({
      key: e.id,
      exerciseId: e.exerciseId,
      exerciseRevisionId: e.exerciseRevisionId,
      sets: e.sets,
      measurementType: e.measurementType,
      targetReps: e.targetReps,
      targetDurationSeconds: e.targetDurationSeconds,
      loadTrackingType: e.loadTrackingTypeSnapshot,
      loadEntryMode: e.loadEntryModeSnapshot,
      loadValue:
        e.plannedLoadValue === null ? null : Number(e.plannedLoadValue),
      legacyWeightKg:
        e.plannedWeightKg === null ? null : Number(e.plannedWeightKg),
      restSeconds: e.restSeconds,
      autoRest: e.autoRest,
      targetRpe: e.targetRpe,
      progressionTarget: e.progressionTarget ?? "",
      coachingNotes: e.coachingNotes ?? "",
    })),
  }));
  const schedule = Array.isArray(version.weeklySchedule)
    ? (version.weeklySchedule as Array<string | null>)
    : null;
  return {
    name,
    slug,
    notes: version.notes ?? "",
    days,
    weeklySchedule:
      schedule?.length === 7
        ? schedule.map((s) => days.find((d) => d.slug === s)?.key ?? null)
        : null,
  };
}
export function duplicateBuilderDocument(
  original: BuilderDocument,
): BuilderDocument {
  const keys = new Map(original.days.map((d) => [d.key, randomUUID()]));
  return {
    ...original,
    name: `${original.name.slice(0, 110)} (copy)`,
    slug: `programme-${randomUUID().slice(0, 8)}`,
    weeklySchedule:
      original.weeklySchedule?.map((k) => (k ? (keys.get(k) ?? null) : null)) ??
      null,
    days: original.days.map((d) => ({
      ...d,
      key: keys.get(d.key)!,
      exercises: d.exercises.map((e) => ({ ...e, key: randomUUID() })),
    })),
  };
}
async function trainee(db: Db, id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, role: true, status: true, email: true },
  });
  if (!user || user.role !== "USER" || user.status !== "ACTIVE")
    throw new LibraryConflict("Choose an active trainee account");
  return user;
}
async function ownedDraft(
  db: Db,
  actor: AuthenticatedUser,
  id: string,
  editable = true,
) {
  assertAdminUser(actor);
  const draft = await db.programmeDraft.findFirst({
    where: { id, authorId: actor.id },
  });
  if (!draft) throw new LibraryConflict("Draft not found");
  if (editable && (draft.archivedAt || draft.publishedAt))
    throw new LibraryConflict(
      "This draft is archived or already published; duplicate it or edit the published programme",
    );
  return draft;
}
export async function createProgrammeDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  input: {
    programId?: string;
    sourceDraftId?: string;
    duplicate?: boolean;
    traineeId?: string | null;
  },
) {
  assertAdminUser(actor);
  return db.$transaction(async (tx) => {
    let document = newBuilderDocument();
    let traineeId = input.traineeId ?? null;
    let programId: string | null = null;
    let baseVersionId: string | null = null;
    let sourceVersionId: string | null = null;
    if (input.programId) {
      const program = await tx.workoutProgram.findUnique({
        where: { id: input.programId },
        include: {
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
            include: versionInclude,
          },
        },
      });
      if (!program || !program.versions[0])
        throw new LibraryConflict("Published programme not found");
      await trainee(tx, program.userId);
      const version = program.versions[0];
      document = versionDocument(
        version,
        version.nameSnapshot ?? program.name,
        program.slug,
      );
      sourceVersionId = version.id;
      if (input.duplicate) {
        document = duplicateBuilderDocument(document);
        traineeId = input.traineeId ?? null;
      } else {
        programId = program.id;
        traineeId = program.userId;
        baseVersionId = version.id;
      }
    } else if (input.sourceDraftId) {
      const source = await ownedDraft(tx, actor, input.sourceDraftId, false);
      document = duplicateBuilderDocument(
        builderDocumentSchema.parse(source.document),
      );
      sourceVersionId = source.publishedVersionId ?? source.sourceVersionId;
    }
    if (traineeId) await trainee(tx, traineeId);
    return tx.programmeDraft.create({
      data: {
        authorId: actor.id,
        traineeId,
        programId,
        baseVersionId,
        sourceVersionId,
        document: json(document),
      },
    });
  });
}
export async function saveProgrammeDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  revision: number,
  raw: unknown,
  traineeId: string | null,
) {
  assertAdminUser(actor);
  const document = builderDocumentSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const draft = await ownedDraft(tx, actor, id);
    if (draft.revision !== revision)
      throw new LibraryConflict(
        "This draft changed in another tab. Reload before editing further.",
      );
    if (draft.programId) {
      const program = await tx.workoutProgram.findUniqueOrThrow({
        where: { id: draft.programId },
      });
      if (program.userId !== traineeId || document.slug !== program.slug)
        throw new LibraryConflict(
          "Existing programme ownership and slug cannot change. Duplicate to assign to someone else.",
        );
    }
    if (traineeId) await trainee(tx, traineeId);
    const saved = await tx.programmeDraft.updateMany({
      where: {
        id,
        authorId: actor.id,
        revision,
        publishedAt: null,
        archivedAt: null,
      },
      data: {
        document: json(document),
        traineeId,
        revision: { increment: 1 },
        preview: Prisma.DbNull,
        previewToken: null,
      },
    });
    if (saved.count !== 1)
      throw new LibraryConflict(
        "Draft changed while saving. Reload before editing further.",
      );
    return { id, revision: revision + 1 };
  });
}
function sameTuple(
  slot: BuilderSlot,
  base: Prisma.WorkoutExerciseGetPayload<object>,
) {
  return (
    base.exerciseId === slot.exerciseId &&
    base.exerciseRevisionId === slot.exerciseRevisionId &&
    base.loadTrackingTypeSnapshot === slot.loadTrackingType &&
    base.loadEntryModeSnapshot === slot.loadEntryMode
  );
}
async function resolveDraft(
  tx: Prisma.TransactionClient,
  draft: Prisma.ProgrammeDraftGetPayload<object>,
  activate: boolean,
) {
  const doc = builderDocumentSchema.parse(draft.document);
  if (!draft.traineeId)
    throw new LibraryConflict(
      "Assign this draft to a trainee before publishing",
    );
  await trainee(tx, draft.traineeId);
  const program = draft.programId
    ? await tx.workoutProgram.findUnique({
        where: { id: draft.programId },
        include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      })
    : null;
  if (
    draft.programId &&
    (!program ||
      program.userId !== draft.traineeId ||
      program.versions[0]?.id !== draft.baseVersionId)
  )
    throw new LibraryConflict(
      "A newer programme version was published. Create a fresh draft; the existing version is unchanged.",
    );
  if (
    !program &&
    (await tx.workoutProgram.findUnique({
      where: { userId_slug: { userId: draft.traineeId, slug: doc.slug } },
    }))
  )
    throw new LibraryConflict(
      "This trainee already has a programme with that slug",
    );
  if (!doc.days.length || doc.days.some((d) => !d.exercises.length))
    throw new LibraryConflict(
      "Each published programme needs training days with at least one exercise",
    );
  if (doc.weeklySchedule && !doc.weeklySchedule.some(Boolean))
    throw new LibraryConflict(
      "Schedule at least one training day or use rotation mode",
    );
  const base = draft.baseVersionId
    ? await tx.programVersion.findUnique({
        where: { id: draft.baseVersionId },
        include: versionInclude,
      })
    : null;
  const source = draft.sourceVersionId
    ? await tx.programVersion.findUnique({
        where: { id: draft.sourceVersionId },
        include: versionInclude,
      })
    : null;
  const existing = base?.days.flatMap((d) => d.workoutExercises) ?? [];
  const sourceSlots = source?.days.flatMap((d) => d.workoutExercises) ?? [];
  // Include source pins and deleted identities for accurate previous-value cards.
  const reviewDocument = { ...doc, days: [...doc.days, ...(base ? versionDocument(base, base.nameSnapshot ?? doc.name, doc.slug).days : [])] };
  const data = await builderCatalogue(tx, reviewDocument);
  const { excluded } = await memberPreferences(tx, draft.traineeId);
  const coachingProfile=await tx.onboardingProfile.findUnique({where:{userId:draft.traineeId}});
  const warnings: string[] = [];
  for (const day of doc.days)
    for (const slot of day.exercises) {
      const identity = data.rows.find((e) => e.id === slot.exerciseId);
      const revision = data.revisions.find(
        (r) => r.id === slot.exerciseRevisionId,
      );
      if (
        !identity ||
        (slot.exerciseRevisionId &&
          (!revision || revision.exerciseId !== identity.id))
      )
        throw new LibraryConflict(
          `${day.name}: exercise revision does not belong to its identity`,
        );
      if(excluded.includes(identity.id) || !permitsCoachingExercise(coachingProfile,identity.id,[...new Set([...identity.requiredEquipment.map(r=>r.equipmentId),...(identity.equipmentId?[identity.equipmentId]:[])])]))throw new LibraryConflict(`${day.name}: ${identity.name} conflicts with this trainee's equipment or exercise restrictions`);
      const retained = existing.some((e) => sameTuple(slot, e));
      const legacy =
        slot.loadTrackingType === null &&
        slot.loadEntryMode === null &&
        [...existing, ...sourceSlots].some((e) => sameTuple(slot, e));
      const p = slot.exerciseRevisionId
        ? data.profiles[slot.exerciseRevisionId]
        : data.catalogue.find((e) => e.id === slot.exerciseId);
      if (!p) throw new LibraryConflict("Exercise definition is missing");
      if (
        !retained &&
        (!p.active ||
          !p.available ||
          identity.currentRevisionId !== slot.exerciseRevisionId)
      )
        throw new LibraryConflict(
          `${p.name}: select an available current catalogue definition before publishing`,
        );
      if (
        retained &&
        (!p.active ||
          !p.available ||
          identity.currentRevisionId !== slot.exerciseRevisionId)
      )
        warnings.push(
          `${p.name}: retaining the existing programme's pinned definition; it is archived, unavailable or superseded.`,
        );
      if (
        slot.measurementType !== p.measurementType ||
        (!legacy &&
          (slot.loadTrackingType !== p.loadTrackingType ||
            slot.loadEntryMode !== p.loadEntryMode))
      )
        throw new LibraryConflict(
          `${p.name}: measurement or load-entry convention does not match its revision`,
        );
      if (
        (slot.loadTrackingType === null || slot.loadEntryMode === null) &&
        !legacy
      )
        throw new LibraryConflict(
          `${p.name}: a verified load-entry convention is required`,
        );
      if (
        slot.loadTrackingType === null
          ? slot.loadValue !== null
          : slot.legacyWeightKg !== null
      )
        throw new LibraryConflict(`${p.name}: ambiguous legacy and typed load`);
      if (
        slot.loadTrackingType === "MACHINE_LEVEL" &&
        slot.loadValue !== null &&
        !Number.isInteger(slot.loadValue)
      )
        throw new LibraryConflict(
          `${p.name}: machine level must be a whole number`,
        );
      if (
        ["BODYWEIGHT", "REPS_ONLY"].includes(slot.loadTrackingType ?? "") &&
        slot.loadValue !== null
      )
        throw new LibraryConflict(
          `${p.name}: this exercise does not support external load`,
        );
    }
  const settings = await tx.appSettings.findUnique({
    where: { userId: draft.traineeId },
    select: {
      activeProgramId: true,
      activeProgram: { select: { activeVersionId: true } },
    },
  });
  const state = createHash("sha256")
    .update(
      JSON.stringify({
        revision: draft.revision,
        program: program
          ? [
              program.id,
              program.updatedAt,
              program.activeVersionId,
              program.versions[0]?.id,
            ]
          : null,
        settings,
        activate,
        exercises: data.rows
          .filter((e) =>
            doc.days.some((d) =>
              d.exercises.some((s) => s.exerciseId === e.id),
            ),
          )
          .map((e) => [
            e.id,
            e.currentRevisionId,
            e.updatedAt,
            e.active,
            e.deletedAt,
            e.mergedIntoId,
            e.equipment?.available,
            e.requiredEquipment.map((r) => [
              r.equipmentId,
              r.equipment.available,
            ]),
          ]),
      }),
    )
    .digest("hex");
  const oldDoc = base
    ? versionDocument(base, base.nameSnapshot ?? program?.name ?? doc.name, doc.slug)
    : null;
  const changes = {
    addedDays: doc.days
      .filter((d) => !oldDoc?.days.some((b) => b.slug === d.slug))
      .map((d) => d.name),
    removedDays:
      oldDoc?.days
        .filter((b) => !doc.days.some((d) => d.slug === b.slug))
        .map((d) => d.name) ?? [],
    renamedDays: doc.days.flatMap((d) => {
      const old = oldDoc?.days.find((b) => b.slug === d.slug);
      return old && old.name !== d.name ? [`${old.name} → ${d.name}`] : [];
    }),
  };
  return {
    doc,
    oldDoc,
    program,
    data,
    state,
    preview: {
      revision: draft.revision,
      traineeId: draft.traineeId,
      versionNumber: (program?.versions[0]?.versionNumber ?? 0) + 1,
      activate,
      summary: `Publish ${doc.name} for the selected trainee${activate ? " and activate it for future workouts" : " without switching their active programme"}. Existing and offline workouts retain their original version.`,
      warnings: [...new Set(warnings)],
      changes,
      analysis: analyseProgramme(doc, data.profiles, data.catalogue),
      details:programmePublicationDetails(oldDoc,doc,Object.fromEntries(data.catalogue.map(e=>[e.id,e.name])),{catalogue:data.catalogue,profiles:data.profiles}),
      state,
    },
  };
}
export async function previewProgrammeDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  revision: number,
  activate: boolean,
  expectedActiveVersionId?:string,
) {
  assertAdminUser(actor);
  return db.$transaction(async (tx) => {
    const draft = await ownedDraft(tx, actor, id);
    if(expectedActiveVersionId){
      if(!draft.traineeId)throw new LibraryConflict("Assign this draft before previewing a programme review");
      const settings=await tx.appSettings.findUnique({where:{userId:draft.traineeId??""},select:{activeProgramId:true,activeProgram:{select:{activeVersionId:true}}}});
      if(draft.baseVersionId!==expectedActiveVersionId||settings?.activeProgramId!==draft.programId||settings?.activeProgram?.activeVersionId!==expectedActiveVersionId)throw new LibraryConflict("The active programme changed. Export fresh review context.");
    }
    if (draft.revision !== revision)
      throw new LibraryConflict("Save or reload this draft before previewing");
    const { preview, doc, oldDoc, data } = await resolveDraft(tx, draft, activate);
    const token = randomUUID();
    await tx.programmeDraft.update({
      where: { id },
      data: {
        preview: json({ ...preview, createdAt: new Date().toISOString() }),
        previewToken: token,
        activate,
      },
    });
    return { ...preview, token, editor: { document: doc, previous: oldDoc, catalogue: data.catalogue, profiles: data.profiles } };
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000});
}
async function completePendingRequest(
  tx: Prisma.TransactionClient,
  userId: string,
  programId: string,
) {
  const program = await tx.workoutProgram.findUniqueOrThrow({
    where: { id: programId },
  });
  if (program.isDemo || program.programmeRequestId) return;
  const request = await tx.programmeRequest.findFirst({
    where: { userId, status: "PENDING", createdProgram: null },
    orderBy: { createdAt: "asc" },
  });
  if (!request) return;
  const claimed = await tx.programmeRequest.updateMany({
    where: { id: request.id, status: "PENDING" },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
  if (claimed.count !== 1)
    throw new LibraryConflict(
      "The trainee's programme request changed; refresh before assigning",
    );
  await tx.workoutProgram.update({
    where: { id: programId },
    data: { programmeRequestId: request.id },
  });
}
export async function publishProgrammeDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  revision: number,
  token: string,
) {
  assertAdminUser(actor);
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "ProgrammeDraft" WHERE id=${id}::uuid FOR UPDATE`;
      const draft = await ownedDraft(tx, actor, id, false);
      if (draft.publishedAt && draft.publishedVersionId)
        return {
          versionId: draft.publishedVersionId,
          programId: draft.programId,
          replayed: true,
        };
      if (
        draft.archivedAt ||
        draft.revision !== revision ||
        draft.previewToken !== token ||
        !draft.preview
      )
        throw new LibraryConflict(
          "Save and review a fresh publication preview",
        );
      const original = draft.preview as { state?: string; createdAt?: string };
      if (
        !original.createdAt ||
        Date.now() - new Date(original.createdAt).getTime() > 30 * 60 * 1000
      )
        throw new LibraryConflict("Publication preview expired; review again");
      const resolved = await resolveDraft(tx, draft, draft.activate);
      if (resolved.state !== original.state)
        throw new LibraryConflict(
          "Programme or catalogue changed after preview; review again",
        );
      const { doc } = resolved;
      const program =
        resolved.program ??
        (await tx.workoutProgram.create({
          data: {
            userId: draft.traineeId!,
            name: doc.name,
            slug: doc.slug,
            status: "DRAFT",
            isDemo: false,
          },
        }));
      const version = await tx.programVersion.create({
        data: {
          programId: program.id,
          versionNumber: resolved.preview.versionNumber,
          source: "MANUAL",
          nameSnapshot: doc.name,
          notes: doc.notes || null,
          weeklySchedule: doc.weeklySchedule
            ? json(
                doc.weeklySchedule.map(
                  (k) => doc.days.find((d) => d.key === k)?.slug ?? null,
                ),
              )
            : Prisma.DbNull,
          days: {
            create: doc.days.map((day, i) => ({
              name: day.name,
              slug: day.slug,
              rotationOrder: i + 1,
              workoutExercises: {
                create: day.exercises.map((e, j) => ({
                  exerciseId: e.exerciseId,
                  exerciseRevisionId: e.exerciseRevisionId,
                  position: j + 1,
                  sets: e.sets,
                  measurementType: e.measurementType,
                  targetReps: e.targetReps,
                  targetDurationSeconds: e.targetDurationSeconds,
                  plannedLoadValue: e.loadValue,
                  plannedWeightKg: e.legacyWeightKg,
                  preferPlannedLoad: true,
                  loadTrackingTypeSnapshot: e.loadTrackingType,
                  loadEntryModeSnapshot: e.loadEntryMode,
                  restSeconds: e.restSeconds,
                  autoRest: e.autoRest,
                  targetRpe: e.targetRpe,
                  progressionTarget: e.progressionTarget || null,
                  coachingNotes: e.coachingNotes || null,
                })),
              },
            })),
          },
        },
      });
      if (draft.activate) {
        await tx.workoutProgram.update({
          where: { id: program.id },
          data: { name: doc.name },
        });
        await setActiveProgramme(tx, draft.traineeId!, program.id, version.id);
        await completePendingRequest(tx, draft.traineeId!, program.id);
      }
      await tx.programmeDraft.update({
        where: { id },
        data: {
          programId: program.id,
          publishedVersionId: version.id,
          publishedAt: new Date(),
          previewToken: null,
        },
      });
      return {
        versionId: version.id,
        programId: program.id,
        versionNumber: version.versionNumber,
        replayed: false,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30000,
    },
  );
}
export async function archiveProgramme(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  expectedUpdatedAt: string,
) {
  assertAdminUser(actor);
  return db.$transaction(
    async (tx) => {
      const program = await tx.workoutProgram.findUnique({ where: { id } });
      if (!program || program.updatedAt.toISOString() !== expectedUpdatedAt)
        throw new LibraryConflict(
          "Programme changed; refresh before archiving",
        );
      await trainee(tx, program.userId);
      await tx.appSettings.updateMany({
        where: { userId: program.userId, activeProgramId: id },
        data: { activeProgramId: null },
      });
      await tx.workoutProgram.update({
        where: { id },
        data: { status: "ARCHIVED" },
      });
      return { archived: true };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
export async function activateBuilderProgramme(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  versionId: string,
) {
  assertAdminUser(actor);
  return db.$transaction(
    async (tx) => {
      const program = await tx.workoutProgram.findUnique({
        where: { id },
        include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      });
      if (!program || program.versions[0]?.id !== versionId)
        throw new LibraryConflict(
          "Programme changed; refresh before assigning the latest version",
        );
      await trainee(tx, program.userId);
      // A stored immutable version can always be reactivated; its pins remain authoritative.
      await tx.workoutProgram.update({
        where: { id },
        data: { name: program.versions[0].nameSnapshot ?? program.name },
      });
      await setActiveProgramme(tx, program.userId, id, versionId);
      await completePendingRequest(tx, program.userId, id);
      return { activated: true };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
export async function archiveProgrammeDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  id: string,
  revision: number,
) {
  const draft = await ownedDraft(db, actor, id);
  if (draft.revision !== revision)
    throw new LibraryConflict("Draft changed; refresh first");
  const result = await db.programmeDraft.updateMany({
    where: { id, authorId: actor.id, revision, publishedAt: null },
    data: {
      archivedAt: new Date(),
      revision: { increment: 1 },
      previewToken: null,
    },
  });
  if (!result.count) throw new LibraryConflict("Draft changed; refresh first");
  return { archived: true };
}
