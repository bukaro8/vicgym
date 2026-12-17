import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";

const preference = z.object({
  exerciseId: z.uuid(),
  name: z.string(),
  replacement: z.string().nullable(),
  days: z.array(z.string()),
  reason: z.string(),
  excluded: z.boolean(),
  changedAt: z.string(),
});

export async function memberPreferences(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const settings = await db.appSettings.findUnique({
    where: { userId },
    select: { exercisePreferences: true },
  });
  return readPreferences(settings?.exercisePreferences);
}

export function readPreferences(value?: Prisma.JsonValue) {
  const preferences = preference.array().parse(value ?? []);
  const excluded = preferences
    .filter((p) => p.excluded)
    .map((p) => p.exerciseId);
  return { preferences, excluded };
}
