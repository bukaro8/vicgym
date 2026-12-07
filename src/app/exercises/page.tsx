import { Dumbbell } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { ExerciseBrowser } from "@/components/exercise-browser";
import { getPrisma } from "@/lib/prisma";
import { requireCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function ExercisesPage() {
  await requireCurrentUser();
  const prisma = getPrisma();
  const [exercises, equipmentCount] = await Promise.all([
    prisma.exercise.findMany({
      where: { active: true, requiredEquipment: { none: { equipment: { available: false } } }, OR: [{ equipmentId: null }, { equipment: { available: true } }] },
      orderBy: { name: "asc" },
      include: {
        media: { orderBy: { sortOrder: "asc" } },
        equipment: { include: { media: { orderBy: { sortOrder: "asc" } } } },
        muscles: { include: { muscle: true } },
        requiredEquipment: { include: { equipment: { select: { name: true } } } },
      },
    }),
    prisma.equipment.count({ where: { available: true } }),
  ]);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-8 sm:py-10">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-primary"><Dumbbell className="size-5" aria-hidden="true" /></span>
          <div>
            <p className="text-sm font-semibold text-primary">Verified catalogue</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Exercises</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">{exercises.length} available exercises using {equipmentCount} photographed equipment records or no equipment.</p>
          </div>
        </div>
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
