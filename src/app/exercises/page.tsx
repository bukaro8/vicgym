import { AppShell } from "@/components/app-shell";
import { ExerciseBrowser } from "@/components/exercise-browser";
import { getPrisma } from "@/lib/prisma";
import { requireCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function ExercisesPage() {
  await requireCurrentUser();
  const prisma = getPrisma();
  const exercises = await prisma.exercise.findMany({
    where: { active: true, requiredEquipment: { none: { equipment: { available: false } } }, OR: [{ equipmentId: null }, { equipment: { available: true } }] },
    orderBy: { name: "asc" },
    include: {
      media: { orderBy: { sortOrder: "asc" } },
      equipment: { include: { media: { orderBy: { sortOrder: "asc" } } } },
      muscles: { include: { muscle: true } },
      requiredEquipment: { include: { equipment: { select: { name: true } } } },
    },
  });

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Exercises</h1>
        <ExerciseBrowser exercises={exercises.map(e => ({
          id: e.id, slug: e.slug, name: e.name, aliases: e.aliases,
          defaultTargetReps: e.defaultTargetReps,
          media: e.media.map(m => ({ storagePath: m.storagePath, altText: m.altText, role: m.role, kind: m.kind, disabled: m.disabled, provider: m.provider })),
          equipment: e.equipment ? { name: e.equipment.name, type: e.equipment.type, media: e.equipment.media.map(m => ({ storagePath: m.storagePath, altText: m.altText, role: m.role, kind: m.kind })) } : null,
          equipmentNames: [...new Set([...e.requiredEquipment.map(r => r.equipment.name), ...(e.equipment ? [e.equipment.name] : [])])],
          muscles: e.muscles.map(m => ({ role: m.role, muscle: { name: m.muscle.name, groupName: m.muscle.groupName } })),
        }))} />
      </main>
    </AppShell>
  );
}
