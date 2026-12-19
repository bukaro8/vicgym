import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { ExerciseCatalogueSummary } from "./exercise-catalogue-option";
import { equipmentTypeLabel } from "@/lib/display";
import { getExercisePrimaryMedia } from "@/lib/exercise-media";

type ExerciseCardProps = {
  exercise: {
    slug: string;
    name: string;
    defaultTargetReps: number;
    equipmentNames?:string[];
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
  return (
    <Link href={`/exercises/${exercise.slug}`} className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
      <ExerciseCatalogueSummary image={primaryPhoto?.storagePath} name={exercise.name}
        muscles={exercise.muscles.map(m=>({name:m.muscle.name,role:m.role}))}
        equipment={exercise.equipmentNames ?? [exercise.equipment?.name ?? equipmentTypeLabel(exercise.equipment?.type)]}/>
      <ArrowUpRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
}
