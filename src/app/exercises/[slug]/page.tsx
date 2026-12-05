import type { RoutePageProps } from "@/lib/page-props";
import { ArrowLeft, BarChart3, Dumbbell, ExternalLink, Repeat2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { OfflineAwareLink } from "@/components/offline-aware-link";
import { AppShell } from "@/components/app-shell";
import { ExerciseMediaViewer } from "@/components/exercise-media-viewer";
import { ResponsiveEquipmentImage } from "@/components/responsive-equipment-image";
import { equipmentTypeLabel } from "@/lib/display";
import { getExercisePrimaryMedia, getExerciseReferenceMedia, getExerciseVideoMedia } from "@/lib/exercise-media";
import { loadInputLabel } from "@/lib/load-tracking";
import { getPrisma } from "@/lib/prisma";
import { requireCurrentUser } from "@/server/auth";
import { preferredExercise } from "@/server/exercise-redirects";

export const dynamic = "force-dynamic";

export default async function ExerciseDetailPage({ params, searchParams }: RoutePageProps<{ slug: string }>) {
  const user = await requireCurrentUser();
  const { workout } = await searchParams;
  const returnSession = typeof workout === "string" && /^[0-9a-f-]{36}$/i.test(workout)
    ? await getPrisma().workoutSession.findFirst({ where: { id: workout, userId: user.id }, select: { id: true, exerciseSessions: { take: 1, select: { id: true } } } }) : null;
  const { slug } = await params;
  const exercise = await getPrisma().exercise.findUnique({
    where: { slug },
    include: {
      requiredEquipment: { include: { equipment: true } },
      media: { orderBy: { sortOrder: "asc" } },
      equipment: { include: { media: { orderBy: { sortOrder: "asc" } } } },
      muscles: { include: { muscle: true } },
    },
  });
  if (!exercise) notFound();
  if (exercise.mergedIntoId && !returnSession) {
    const preferred = await preferredExercise(getPrisma(), exercise.id);
    redirect(`/exercises/${preferred.slug}`);
  }
  if (exercise.deletedAt && !returnSession) notFound();

  const primaryMuscle = exercise.muscles.find((relationship) => relationship.role === "PRIMARY")?.muscle;
  const secondaryMuscles = exercise.muscles.filter((relationship) => relationship.role === "SECONDARY").map((relationship) => relationship.muscle);
  const primaryPhoto = getExercisePrimaryMedia(exercise);
  const referencePhotos = getExerciseReferenceMedia(exercise);
  const movementVideo = getExerciseVideoMedia(exercise);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
        {returnSession && <OfflineAwareLink href={`/workouts/${returnSession.id}`} offlineHref={`/offline/workout/${returnSession.id}/${returnSession.exerciseSessions[0]?.id ?? "all"}`} className="mb-2 flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft className="size-4"/>Back to workout</OfflineAwareLink>}
        <Link href="/exercises" className="inline-flex items-center gap-2 rounded-xl py-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" />All exercises</Link>
        <article className="mt-3 overflow-hidden rounded-3xl border bg-card shadow-sm">
          <div className="overflow-hidden border-b bg-muted">
            <ExerciseMediaViewer image={primaryPhoto} videoPath={movementVideo?.sourceUrl ?? movementVideo?.storagePath} />
          </div>
          <div className="p-5 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-primary">{equipmentTypeLabel(exercise.equipment?.type)}</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-5xl">{exercise.name}</h1>
                <p className="mt-3 text-sm text-muted-foreground">{exercise.equipment?.name ?? "Bodyweight / no equipment"}</p>
              </div>
              {exercise.techniqueUrl && (
                <a href={exercise.techniqueUrl ?? "#"} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground">YouTube tutorial<ExternalLink className="size-4" aria-hidden="true" /></a>
              )}
            </div>

            <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border bg-background p-4"><Dumbbell className="size-5 text-primary" aria-hidden="true" /><p className="mt-3 text-xs text-muted-foreground">Primary muscle</p><p className="mt-1 font-semibold">{primaryMuscle?.name ?? "—"}</p></div>
              <div className="rounded-2xl border bg-background p-4"><Repeat2 className="size-5 text-primary" aria-hidden="true" /><p className="mt-3 text-xs text-muted-foreground">Default target</p><p className="mt-1 font-semibold">{exercise.measurementType === "DURATION" ? `${exercise.defaultDurationSeconds}s` : `${exercise.defaultTargetReps} reps`}{exercise.repMode === "PER_SIDE" ? " per side" : ""}</p></div>
              <div className="rounded-2xl border bg-background p-4"><p className="text-xs text-muted-foreground">Secondary muscles</p><p className="mt-2 font-semibold leading-6">{secondaryMuscles.length ? secondaryMuscles.map((muscle) => muscle.name).join(", ") : "None recorded"}</p></div>
              <div className="rounded-2xl border bg-background p-4"><p className="text-xs text-muted-foreground">Load tracking</p><p className="mt-2 font-semibold leading-6">{loadInputLabel(exercise.loadTrackingType, exercise.loadEntryMode) ?? (exercise.loadTrackingType === "BODYWEIGHT" ? "Bodyweight" : "Reps only")}</p></div>
            </div>
            {exercise.instructions && <section className="mt-5"><h2 className="font-semibold">Instructions</h2><p>{exercise.instructions}</p></section>}
            {exercise.techniqueGuidance && <section className="mt-5"><h2 className="font-semibold">Technique</h2><p>{exercise.techniqueGuidance}</p></section>}
            <p className="mt-4">Default rest {exercise.defaultRestSeconds}s</p>
            {exercise.requiredEquipment.length > 0 && <p>Requires {exercise.requiredEquipment.map((item) => item.equipment.name).join(" and ")}</p>}
            {!exercise.active && <p>Archived exercise</p>}
            <Link href={`/progress/exercises/${exercise.slug}`} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-2xl border bg-background px-4 text-sm font-semibold text-primary"><BarChart3 className="size-4" />View progress history</Link>
          </div>
        </article>

        {referencePhotos.length > 0 && (
          <section className="mt-8" aria-labelledby="reference-photos-title">
            <h2 id="reference-photos-title" className="text-xl font-semibold tracking-tight">Reference photos</h2>
            <p className="mt-1 text-sm text-muted-foreground">Label and alternate views of the same verified equipment.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {referencePhotos.map((photo) => (
                <figure key={photo.id} className="overflow-hidden rounded-3xl border bg-card">
                  <ResponsiveEquipmentImage image={photo} sizes="(max-width: 640px) 100vw, 50vw" />
                  <figcaption className="px-4 py-3 text-xs text-muted-foreground">Original: {photo.sourceFilename}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}
      </main>
    </AppShell>
  );
}
