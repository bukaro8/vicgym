import {applyExerciseCorrections,exerciseCorrectionsVersion} from "./exercise-corrections";
import { capabilityMuscles, capabilityEquipment } from "../src/data/catalogue-capabilities";
import {
  MediaRole,
  MuscleRole,
} from "../src/generated/prisma/enums";
import { DEFAULT_TARGET_REPS, equipmentSeed, exerciseDbMediaSeed, exerciseSeed, localExerciseMediaSeed, localExerciseMediaStem, mediaStem, muscleSeed } from "../src/data/phase-2-catalogue";
import { getPrisma } from "../src/lib/prisma";
import { createHash } from "node:crypto";
import type { Prisma } from "../src/generated/prisma/client";


async function installCatalogueRows(prisma: Prisma.TransactionClient) {
  const equipmentIds = new Map<string, string>();
  const muscleIds = new Map<string, string>();
  const exerciseIds = new Map<string, string>();

  for (const item of equipmentSeed) {
    const equipment = await prisma.equipment.upsert({
      where: { slug: item.slug },
      create: {
        slug: item.slug,
        name: item.name,
        type: item.type,
        notes: item.notes,
        available: true,
      },
      update: {},
    });
    equipmentIds.set(item.slug, equipment.id);

    for (const [sortOrder, photo] of item.photos.entries()) {
      await prisma.exerciseMedia.upsert({
        where: {
          equipmentId_sourceFilename: {
            equipmentId: equipment.id,
            sourceFilename: photo.filename,
          },
        },
        create: {
          equipmentId: equipment.id,
          role: photo.role as MediaRole,
          storagePath: `${mediaStem(item.slug, photo.filename)}-1280.webp`,
          sourceFilename: photo.filename,
          altText: photo.alt,
          sortOrder,
        },
        update: {},
      });
    }
  }

  for (const item of muscleSeed) {
    const muscle = await prisma.muscle.upsert({
      where: { slug: item.slug },
      create: item,
      update: {},
    });
    muscleIds.set(item.slug, muscle.id);
  }

  for (const item of exerciseSeed) {
    // Existing identities and all their editorial associations belong to the database.
    if (await prisma.exercise.findUnique({ where: { slug: item.slug } })) continue;
    const equipmentId = item.equipmentSlug ? equipmentIds.get(item.equipmentSlug) : null;
    if (item.equipmentSlug && !equipmentId) {
      throw new Error(`Missing verified equipment: ${item.equipmentSlug}`);
    }

    const exercise = await prisma.exercise.create({
      data: {
        slug: item.slug,
        name: item.name,
        equipmentId,
        defaultTargetReps: DEFAULT_TARGET_REPS,
        instructions: item.instructions, techniqueGuidance: item.techniqueGuidance, defaultRestSeconds: item.defaultRestSeconds ?? 90,
        active: true,
        repMode: item.repMode,
        loadEntryMode: item.loadEntryMode,
        loadTrackingType: item.loadTrackingType,
      },
    });
    exerciseIds.set(item.slug, exercise.id);

    const relationships = [
      { slug: item.primaryMuscle, role: MuscleRole.PRIMARY },
      ...item.secondaryMuscles.map((slug) => ({ slug, role: MuscleRole.SECONDARY })),
    ];

    for (const relationship of relationships) {
      const muscleId = muscleIds.get(relationship.slug)!;
      await prisma.exerciseMuscle.upsert({
        where: { exerciseId_muscleId: { exerciseId: exercise.id, muscleId } },
        create: { exerciseId: exercise.id, muscleId, role: relationship.role },
        update: { role: relationship.role },
      });
    }
  }

  for (const media of localExerciseMediaSeed) {
    const exerciseId = exerciseIds.get(media.exerciseSlug);
    if (!exerciseId) continue;
    await prisma.exerciseMedia.upsert({
      where: { exerciseId_provider_externalId_kind: { exerciseId, provider: "vicgym-local", externalId: media.filename, kind: "IMAGE" } },
      create: { exerciseId, role: MediaRole.PRIMARY, kind: "IMAGE", storagePath: `${localExerciseMediaStem(media.exerciseSlug, media.filename)}-1280.webp`, sourceFilename: media.filename, altText: media.alt, provider: "vicgym-local", externalId: media.filename, attribution: "VicGym supplied exercise movement image.", sortOrder: 0 },
      update: { role: MediaRole.PRIMARY, storagePath: `${localExerciseMediaStem(media.exerciseSlug, media.filename)}-1280.webp`, sourceFilename: media.filename, altText: media.alt, attribution: "VicGym supplied exercise movement image.", sortOrder: 0 },
    });
  }

  for (const media of exerciseDbMediaSeed) {
    const exerciseId = exerciseIds.get(media.exerciseSlug);
    if (!exerciseId) continue;
    const storagePath = `/media/exercises/${media.exerciseSlug}/${media.sourceFilename.replace(/-source$/, "")}-1280.webp`;
    const attribution = "ExerciseDB media via AscendAPI. Provider licence and plan terms apply; plan media may be watermarked.";
    await prisma.exerciseMedia.upsert({
      where: { exerciseId_provider_externalId_kind: { exerciseId, provider: "ascendapi-exercisedb", externalId: media.externalId, kind: "IMAGE" } },
      create: { exerciseId, role: MediaRole.PRIMARY, kind: "IMAGE", storagePath, sourceFilename: media.sourceFilename, altText: media.alt, provider: "ascendapi-exercisedb", externalId: media.externalId, sourceUrl: media.sourceUrl, attribution, sortOrder: 0 },
      update: { role: MediaRole.PRIMARY, storagePath, sourceFilename: media.sourceFilename, altText: media.alt, sourceUrl: media.sourceUrl, attribution, sortOrder: 0 },
    });
    if (media.videoUrl) {
      await prisma.exerciseMedia.upsert({
        where: { exerciseId_provider_externalId_kind: { exerciseId, provider: "ascendapi-exercisedb", externalId: media.externalId, kind: "VIDEO" } },
        create: { exerciseId, role: MediaRole.REFERENCE, kind: "VIDEO", storagePath: media.videoUrl, sourceFilename: `${media.externalId}-video`, altText: `${media.alt.replace(" movement demonstration supplied by ExerciseDB", "")} movement video`, provider: "ascendapi-exercisedb", externalId: media.externalId, sourceUrl: media.videoUrl, attribution, sortOrder: 0 },
        update: { role: MediaRole.REFERENCE, storagePath: media.videoUrl, sourceFilename: `${media.externalId}-video`, altText: `${media.alt.replace(" movement demonstration supplied by ExerciseDB", "")} movement video`, sourceUrl: media.videoUrl, attribution, sortOrder: 0 },
      });
    }
  }

  for (const item of exerciseSeed) {
    const id = exerciseIds.get(item.slug);
    if (!id) continue;
    if (item.equipmentSlug) await prisma.exerciseRequiredEquipment.create({
      data: { exerciseId: id, equipmentId: equipmentIds.get(item.equipmentSlug)! },
    });
    for (const requirement of item.equipmentRequirements ?? []) {
      const slug = requirement.includes("incline bench") ? "incline-bench" : requirement.includes("flat weight bench") ? "flat-bench" : null;
      if (!slug) continue;
      const bench = await prisma.equipment.findUniqueOrThrow({ where: { slug } });
      await prisma.exerciseRequiredEquipment.create({ data: { exerciseId: id, equipmentId: bench.id } });
    }
    await prisma.$queryRaw`SELECT publish_exercise_revision(${id}::uuid)`;
  }

  console.log(
    `Seeded ${equipmentSeed.length} shared equipment records, ${exerciseSeed.length} shared exercises, and ${muscleSeed.length} shared muscles.`,
  );
}

export const catalogueVersion = "v1-baseline";
const checksum = createHash("sha256").update(JSON.stringify({
  equipmentSeed, muscleSeed, exerciseSeed, localExerciseMediaSeed, exerciseDbMediaSeed,
})).digest("hex");

export async function importCatalogue(prisma: ReturnType<typeof getPrisma>, version: string) {
  if(version===exerciseCorrectionsVersion){const actor=await prisma.user.findFirst({where:{role:"ADMIN",status:"ACTIVE"},select:{id:true,email:true,role:true}});if(!actor)throw new Error("Bootstrap an administrator before this explicit correction import");return applyExerciseCorrections(prisma,actor);}
  if (version === "v2-capabilities-1") return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(83194721)`;
    const checksum = createHash("sha256").update(JSON.stringify({ capabilityMuscles, capabilityEquipment, legacyBenchTypeUpgrade: 1 })).digest("hex");
    const previous = await tx.catalogueImport.findUnique({ where: { version } });
    if (previous) {
      if (previous.checksum !== checksum) throw new Error("Capability import checksum changed");
      return { imported: false, version };
    }
    for (const item of capabilityMuscles) await tx.muscle.upsert({ where: { slug: item.slug }, create: item, update: {} });
    for (const item of capabilityEquipment) await tx.equipment.upsert({ where: { slug: item.slug },
      create: { ...item, notes: "Catalogue capability; confirm physical availability before use", available: false }, update: {} });
    // Correct only the exact known migration-created bench classification; retain identity and availability.
    await tx.equipment.updateMany({ where: { slug: { in: ["flat-bench", "incline-bench"] }, type: "STEP", notes: "Weight bench required by catalogue movements" }, data: { type: "BENCH" } });
    await tx.catalogueImport.create({ data: { version, checksum } });
    return { imported: true, version };
  });
  if (version !== catalogueVersion) throw new Error("Unknown catalogue version");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(83194721)`;
    const previous = await tx.catalogueImport.findUnique({ where: { version } });
    if (previous) {
      if (previous.checksum !== checksum) throw new Error("Imported catalogue checksum changed. Create a new version instead.");
      return { imported: false, version };
    }
    await installCatalogueRows(tx);
    await tx.catalogueImport.create({ data: { version, checksum } });
    return { imported: true, version };
  }, { timeout: 120000 });
}
