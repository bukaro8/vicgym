import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { ExerciseThumbnail } from "./exercise-thumbnail";
import { equipmentTypeLabel } from "@/lib/display";
import { getExercisePrimaryMedia } from "@/lib/exercise-media";

type ExerciseCardProps = {
  exercise: {
    slug: string;
    name: string;
    defaultTargetReps: number;
    media: Array<{ storagePath: string; altText: string; role: string; kind?: string }>;
    equipment: {
      name: string;
      type: string;
      media: Array<{ storagePath: string; altText: string; role: string; kind?: string }>;
    } | null;
    muscles: Array<{ role: string; muscle: { name: string } }>;
  };
};

export function ExerciseCard({ exercise }: Readonly<ExerciseCardProps>) {
  const primaryPhoto = getExercisePrimaryMedia(exercise);
  const primaryMuscle = exercise.muscles.find((relationship) => relationship.role === "PRIMARY")?.muscle.name;
  const secondaryMuscles = exercise.muscles.filter((relationship) => relationship.role === "SECONDARY").map((relationship) => relationship.muscle.name);

  return (
    <Link href={`/exercises/${exercise.slug}`} className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
      <ExerciseThumbnail path={primaryPhoto?.storagePath} name={exercise.name} className="size-20" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold leading-5">{exercise.name}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{primaryMuscle ?? "Muscle mapping pending"}</p>
        {secondaryMuscles.length > 0 && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{secondaryMuscles.join(", ")}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{exercise.equipment?.name ?? equipmentTypeLabel(exercise.equipment?.type)}</p>
      </div>
      <ArrowUpRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
}
