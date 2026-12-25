import { z } from "zod";
import { revalidatePath } from "next/cache";
import {
  assertSameOriginJson,
  RequestPolicyError,
} from "@/lib/http/same-origin";
import { authenticationErrorResponse } from "@/lib/http/auth-response";
import {
  exerciseTrainingConfig,
  exerciseGuidance,
  readTrainingSettings,
  trainingSettings,
} from "@/lib/training-config";
import { getPrisma } from "@/lib/prisma";
import { getActiveProgramme } from "@/server/active-programme";
import { requireApiUser } from "@/server/auth";

const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("settings"),
    settings: trainingSettings
      .pick({
        objective: true,
        minimumRir: true,
        breakDays: true,
        maxKgStepPercent: true,
        minimumRecoveryHours: true,
      })
      .required()
      .extend({ loadIncreaseExposures: z.number().int().min(2).max(3).optional() })
      .strict(),
  }),
  z.object({ action: z.literal("guidance"), guidance: exerciseGuidance }),
  z.object({ action: z.literal("exercise"), config: exerciseTrainingConfig }),
  z.object({
    action: z.literal("recovery"),
    recovery: z.enum(["READY", "TIRED", "DELOAD"]),
  }),
]);
export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const { id: userId } = await requireApiUser();
    const body = await request.text();
    if (body.length > 16000)
      return Response.json(
        { error: "Settings request is too large." },
        { status: 413 },
      );
    const input = command.parse(JSON.parse(body));
    const db = getPrisma();
    const saved = await db.$transaction(
      async (tx) => {
        const stored = await tx.appSettings.findUnique({
          where: { userId },
          select: { trainingSettings: true },
        });
        const settings = readTrainingSettings(stored?.trainingSettings);
        if (input.action === "settings") {
          const { loadIncreaseExposures, ...rest } = input.settings;
          Object.assign(settings, rest);
          if (loadIncreaseExposures !== undefined) settings.loadIncreaseExposures = loadIncreaseExposures;
        }
        if (input.action === "recovery") {
          settings.recovery = input.recovery;
          settings.recoveryAt = new Date().toISOString();
        }
        if (input.action === "guidance") {
          if (!await tx.exercise.findUnique({where:{id:input.guidance.exerciseId},select:{id:true}})) return null;
          settings.guidance = settings.guidance.filter(item=>item.exerciseId!==input.guidance.exerciseId);
          if (input.guidance.hold || input.guidance.notes) settings.guidance.push(input.guidance);
        }
        if (input.action === "exercise") {
          const active = await getActiveProgramme(tx, userId);
          const slot = active?.activeVersion?.days
            .flatMap((day) => day.workoutExercises)
            .find(
              (e) =>
                e.exerciseId === input.config.exerciseId &&
                e.exerciseRevisionId === input.config.revisionId,
            );
          if (!slot) return null;
          if (
            input.config.loads.length &&
            (!["KILOGRAM", "MACHINE_LEVEL"].includes(
              slot.loadTrackingTypeSnapshot ?? "",
            ) ||
              (slot.loadTrackingTypeSnapshot === "MACHINE_LEVEL" &&
                input.config.loads.some((n) => !Number.isInteger(n))))
          )
            return null;
          settings.exercises = settings.exercises.filter(
            (e) => e.exerciseId !== slot.exerciseId,
          );
          settings.exercises.push({
            ...input.config,
            loads: [...new Set(input.config.loads)].sort((a, b) => a - b),
          });
        }
        const validated = trainingSettings.parse(settings);
        await tx.appSettings.upsert({
          where: { userId },
          create: { userId, trainingSettings: validated },
          update: { trainingSettings: validated },
        });
        return validated;
      },
      { isolationLevel: "Serializable" },
    );
    if (!saved)
      return Response.json(
        {
          error:
            "Choose a current programme exercise and valid resistance values.",
        },
        { status: 409 },
      );
    revalidatePath("/training");
    return Response.json(saved, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const auth = authenticationErrorResponse(error);
    if (auth) return auth;
    if (error instanceof RequestPolicyError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json(
        { error: "Check the ranges and equipment values." },
        { status: 400 },
      );
    return Response.json(
      { error: "Could not save training settings. Refresh and try again." },
      { status: 409 },
    );
  }
}
