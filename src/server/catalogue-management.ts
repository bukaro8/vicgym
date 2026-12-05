import { z } from "zod";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import {
  sameMeasurement,
  detectDuplicateExercises,
} from "@/lib/catalogue-duplicates";
import { LibraryConflict } from "./exercise-library";
import { publishExerciseRevision } from "./catalogue-revisions";
import { loadCatalogueLibrary } from "./catalogue-library";

const ids = z
  .array(z.string().uuid())
  .min(1)
  .max(1000)
  .refine((v) => new Set(v).size === v.length, "Repeated exercise selection");
export const catalogueOperationSchema = z
  .object({
    kind: z.enum(["ARCHIVE", "REACTIVATE", "DELETE", "MERGE"]),
    ids,
    preferredId: z.string().uuid().optional(),
    metadataFromId: z.string().uuid().optional(),
    fields: z
      .array(
        z.enum([
          "name",
          "instructions",
          "techniqueGuidance",
          "defaults",
          "muscles",
          "equipment",
          "image",
          "video",
          "techniqueUrl",
          "movementPattern",
          "variationTags",
        ]),
      )
      .max(11)
      .default([]),
    aliases: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
  })
  .strict();
export type CatalogueOperationInput = z.infer<typeof catalogueOperationSchema>;
export type CataloguePlan = {
  eligible: Array<{ id: string; name: string }>;
  blocked: Array<{ id: string; name: string; reason: string }>;
  unchanged: number;
  state: string;
  summary: string;
  details?: string[];
};
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const include = {
  muscles: true,
  requiredEquipment: true,
  media: true,
  _count: {
    select: {
      workoutExercises: true,
      exerciseSessions: true,
      mergedExercises: true,
      revisions: true,
    },
  },
} as const;
async function makePlan(
  tx: Prisma.TransactionClient,
  input: CatalogueOperationInput,
) {
  const rows = await tx.exercise.findMany({
    where: { id: { in: input.ids } },
    include,
    orderBy: { id: "asc" },
  });
  if (rows.length !== input.ids.length)
    throw new LibraryConflict(
      "An exercise no longer exists; refresh the catalogue",
    );
  const plan: CataloguePlan = {
    eligible: [],
    blocked: [],
    unchanged: 0,
    state: JSON.stringify(
      rows.map((e) => [
        e.id,
        e.currentRevisionId,
        e.updatedAt,
        e._count,
        e.deletedAt,
        e.mergedIntoId,
      ]),
    ),
    summary: "",
  };
  if (input.kind === "MERGE") {
    const target = rows.find((e) => e.id === input.preferredId);
    if (!target || rows.length < 2)
      throw new LibraryConflict(
        "Choose a preferred exercise and at least one redundant identity",
      );
    if (!target.active || target.deletedAt || target.mergedIntoId)
      throw new LibraryConflict(
        "The preferred exercise must be active and not already merged or removed",
      );
    if (
      input.metadataFromId &&
      !rows.some((e) => e.id === input.metadataFromId)
    )
      throw new LibraryConflict(
        "Metadata donor must be selected in this merge",
      );
    const donor = rows.find((e) => e.id === input.metadataFromId) ?? target;
    for (const field of input.fields)
      if (
        (field === "image" || field === "video") &&
        !donor.media.some(
          (m) =>
            !m.disabled && m.kind === (field === "image" ? "IMAGE" : "VIDEO"),
        )
      )
        throw new LibraryConflict(
          `The selected donor has no ${field} to retain`,
        );
    if (
      new Set(
        (input.aliases ?? rows.flatMap((e) => [e.name, ...e.aliases])).map(
          (a) => a.toLowerCase(),
        ),
      ).size > 50
    )
      throw new LibraryConflict("Choose at most 50 useful alternative names");
    for (const e of rows) {
      if (e.deletedAt || e.mergedIntoId)
        throw new LibraryConflict(
          "A selected identity was already merged or removed",
        );
      if (
        !sameMeasurement(
          { ...e, loadMultiplier: Number(e.loadMultiplier) },
          { ...target, loadMultiplier: Number(target.loadMultiplier) },
        )
      )
        throw new LibraryConflict(
          "Measurement conventions differ. Merge cannot convert historical or future loads; retain separate identities",
        );
      if (e.id !== target.id) plan.eligible.push({ id: e.id, name: e.name });
    }
    plan.summary = `Merge ${plan.eligible.length} identities into ${target.name}. Existing programme slots and workout revision pins stay unchanged. Future selections use the preferred exercise. There is no automatic unmerge action.`;
    plan.details = [
      `Preferred identity: ${target.name} [${target.slug}]`,
      `Metadata donor: ${donor.name} [${donor.slug}]`,
      `Alternative names: ${(input.aliases ?? rows.flatMap((e) => [e.name, ...e.aliases])).join(", ") || "None"}`,
      `Retained references on redundant identities: ${rows.filter((e) => e.id !== target.id).reduce((n, e) => n + e._count.workoutExercises, 0)} programme slots and ${rows.filter((e) => e.id !== target.id).reduce((n, e) => n + e._count.exerciseSessions, 0)} performed exercises.`,
    ];
  } else
    for (const e of rows) {
      let reason = "";
      if (e.deletedAt) reason = "Already permanently removed";
      else if (e.mergedIntoId)
        reason = "Merged identity; use its preferred exercise";
      else if (
        input.kind === "DELETE" &&
        (e._count.workoutExercises ||
          e._count.exerciseSessions ||
          e._count.mergedExercises)
      )
        reason = `Protected references: ${e._count.workoutExercises} programme slots, ${e._count.exerciseSessions} performed exercises, ${e._count.mergedExercises} redirects`;
      if (reason) plan.blocked.push({ id: e.id, name: e.name, reason });
      else if (
        input.kind !== "DELETE" &&
        e.active === (input.kind === "REACTIVATE")
      )
        plan.unchanged++;
      else plan.eligible.push({ id: e.id, name: e.name });
    }
  if (!plan.summary)
    plan.summary = `${input.kind === "DELETE" ? "Permanently remove" : input.kind === "ARCHIVE" ? "Archive" : "Reactivate"} ${plan.eligible.length} exercises; ${plan.blocked.length} protected; ${plan.unchanged} already unchanged.${input.kind === "DELETE" ? " Removal cannot be undone in the library. Immutable audit data and compatibility tombstones are retained for published identities." : ""}`;
  return { rows, plan };
}
export async function previewCatalogueOperation(
  db: PrismaClient,
  actor: AuthenticatedUser,
  raw: unknown,
) {
  assertAdminUser(actor);
  const input = catalogueOperationSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const { plan } = await makePlan(tx, input);
    return tx.catalogueOperation.create({
      data: {
        ownerId: actor.id,
        kind: input.kind,
        input: json(input),
        preview: json(plan),
      },
    });
  });
}
async function copyMedia(
  tx: Prisma.TransactionClient,
  targetId: string,
  donorId: string,
  kind: "IMAGE" | "VIDEO",
) {
  const rows = await tx.exerciseMedia.findMany({
    where: { exerciseId: donorId, kind, disabled: false },
  });
  if (!rows.length)
    throw new LibraryConflict(
      `The selected donor has no ${kind.toLowerCase()} to retain`,
    );
  await tx.exerciseMedia.updateMany({
    where: { exerciseId: targetId, kind },
    data: { disabled: true },
  });
  for (const m of rows) {
    const prior = await tx.exerciseMedia.findFirst({
      where: {
        exerciseId: targetId,
        kind,
        provider: m.provider,
        externalId: m.externalId,
        storagePath: m.storagePath,
      },
    });
    if (prior)
      await tx.exerciseMedia.update({
        where: { id: prior.id },
        data: { disabled: false, role: m.role, altText: m.altText },
      });
    else {
      const { id: _id, createdAt: _created, updatedAt: _updated, ...copy } = m;
      void _id;
      void _created;
      void _updated;
      await tx.exerciseMedia.create({
        data: { ...copy, exerciseId: targetId },
      });
    }
  }
}
export async function applyCatalogueOperation(
  db: PrismaClient,
  actor: AuthenticatedUser,
  operationId: string,
) {
  assertAdminUser(actor);
  z.string().uuid().parse(operationId);
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('vicgym-catalogue-management',0))`;
      const operation = await tx.catalogueOperation.findFirst({
        where: { id: operationId, ownerId: actor.id },
      });
      if (!operation) throw new LibraryConflict("Operation preview not found");
      if (operation.appliedAt) return operation.result;
      if (Date.now() - operation.createdAt.getTime() > 30 * 60 * 1000)
        throw new LibraryConflict("Confirmation expired; preview again");
      const input = catalogueOperationSchema.parse(operation.input);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "Exercise" WHERE id IN (${Prisma.join(input.ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
      );
      const { rows, plan } = await makePlan(tx, input);
      const original = operation.preview as unknown as CataloguePlan;
      if (plan.state !== original.state)
        throw new LibraryConflict(
          "Catalogue or references changed after preview; review a fresh confirmation",
        );
      if (input.kind === "MERGE") {
        const target = rows.find((e) => e.id === input.preferredId)!,
          donor = rows.find((e) => e.id === input.metadataFromId) ?? target;
        const alternatives =
          input.aliases ?? rows.flatMap((e) => [e.name, ...e.aliases]);
        const aliases = [
          ...new Map(
            alternatives.map((a) => [a.trim().toLowerCase(), a.trim()]),
          ).values(),
        ].filter((a) => a.toLowerCase() !== target.name.toLowerCase());
        const data: Prisma.ExerciseUpdateInput = { aliases };
        for (const field of input.fields) {
          if (field === "name") {
            data.name = donor.name;
            data.aliases = [...new Set([...aliases, target.name])].filter(
              (a) => a !== donor.name,
            );
          }
          if (
            field === "instructions" ||
            field === "techniqueGuidance" ||
            field === "techniqueUrl" ||
            field === "movementPattern"
          )
            data[field] = donor[field];
          if (field === "variationTags")
            data.variationTags = donor.variationTags;
          if (field === "defaults")
            Object.assign(data, {
              defaultTargetReps: donor.defaultTargetReps,
              defaultRestSeconds: donor.defaultRestSeconds,
              defaultDurationSeconds: donor.defaultDurationSeconds,
            });
          if (field === "muscles") {
            await tx.exerciseMuscle.deleteMany({
              where: { exerciseId: target.id },
            });
            await tx.exerciseMuscle.createMany({
              data: donor.muscles.map((m) => ({
                exerciseId: target.id,
                muscleId: m.muscleId,
                role: m.role,
              })),
            });
          }
          if (field === "equipment") {
            data.equipment = donor.equipmentId
              ? { connect: { id: donor.equipmentId } }
              : { disconnect: true };
            await tx.exerciseRequiredEquipment.deleteMany({
              where: { exerciseId: target.id },
            });
            await tx.exerciseRequiredEquipment.createMany({
              data: donor.requiredEquipment.map((r) => ({
                exerciseId: target.id,
                equipmentId: r.equipmentId,
              })),
            });
          }
          if (
            (field === "image" || field === "video") &&
            donor.id !== target.id
          )
            await copyMedia(
              tx,
              target.id,
              donor.id,
              field === "image" ? "IMAGE" : "VIDEO",
            );
        }
        await tx.exercise.update({ where: { id: target.id }, data });
        await publishExerciseRevision(tx, target.id);
        const sourceIds = plan.eligible.map((e) => e.id);
        await tx.exercise.updateMany({
          where: { mergedIntoId: { in: sourceIds } },
          data: { mergedIntoId: target.id },
        });
        for (const e of plan.eligible) {
          await tx.exercise.update({
            where: { id: e.id },
            data: { active: false, mergedIntoId: target.id },
          });
          await publishExerciseRevision(tx, e.id);
        }
      } else
        for (const e of plan.eligible) {
          const row = rows.find((r) => r.id === e.id)!;
          if (input.kind === "DELETE") {
            if (row._count.revisions === 0) {
              await tx.exerciseRequiredEquipment.deleteMany({
                where: { exerciseId: e.id },
              });
              await tx.exercise.delete({ where: { id: e.id } });
            } else
              await tx.exercise.update({
                where: { id: e.id },
                data: { active: false, deletedAt: new Date() },
              });
          } else {
            await tx.exercise.update({
              where: { id: e.id },
              data: { active: input.kind === "REACTIVATE" },
            });
            await publishExerciseRevision(tx, e.id);
          }
        }
      const result = json({
        kind: input.kind,
        changed: plan.eligible.length,
        blocked: plan.blocked,
        unchanged: plan.unchanged,
        summary: plan.summary,
        preferredId: input.preferredId ?? null,
      });
      await tx.catalogueOperation.update({
        where: { id: operation.id },
        data: { result, appliedAt: new Date() },
      });
      return result;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30000,
    },
  );
}
export async function dismissDuplicate(
  db: PrismaClient,
  actor: AuthenticatedUser,
  pairKey: string,
  reason: string,
) {
  assertAdminUser(actor);
  z.string().min(1).max(500).parse(reason);
  const candidate = detectDuplicateExercises(
    (await loadCatalogueLibrary(db)).filter((e) => !e.mergedIntoId),
  ).find((c) => c.pairKey === pairKey);
  if (!candidate)
    throw new LibraryConflict("Suggestion changed; refresh duplicate analysis");
  return db.exerciseDuplicateDismissal.upsert({
    where: { pairKey },
    create: {
      pairKey,
      fingerprint: candidate.fingerprint,
      ownerId: actor.id,
      reason,
    },
    update: {
      fingerprint: candidate.fingerprint,
      ownerId: actor.id,
      reason,
      createdAt: new Date(),
    },
  });
}
