import { ExerciseThumbnail } from "./exercise-thumbnail";

export function ExerciseCatalogueSummary({
  name,
  image,
  muscles,
  equipment,
  load,
  variant,
}: {
  name: string;
  image?: string | null;
  muscles?: { name: string; role: string }[];
  equipment?: string[];
  load?: string | null;
  variant?: "browse";
}) {
  const primary = muscles
    ?.filter((m) => m.role === "PRIMARY")
    .map((m) => m.name);
  const secondary = muscles
    ?.filter((m) => m.role === "SECONDARY")
    .map((m) => m.name);
  return (
    <>
      <ExerciseThumbnail path={image} name={name} className={variant === "browse" ? "size-20 sm:size-24" : undefined} />
      <span className="grid min-w-0 flex-1 gap-1 text-xs text-muted-foreground">
        <strong className={variant === "browse" ? "text-base leading-tight text-foreground" : "text-sm leading-tight text-foreground"}>
          {name}
        </strong>
        {!!primary?.length && <span>Primary · {primary.join(", ")}</span>}
        {!!secondary?.length && (
          <span className="line-clamp-2">
            Secondary · {secondary.join(", ")}
          </span>
        )}
        <span>
          {equipment?.join(", ") || "No equipment"}
          {load && " · " + load}
        </span>
      </span>
    </>
  );
}

export function ExerciseCatalogueFilters({
  muscles,
  equipment,
  muscle,
  gear,
  onMuscle,
  onEquipment,
}: {
  muscles: string[];
  equipment: string[];
  muscle: string;
  gear: string;
  onMuscle: (value: string) => void;
  onEquipment: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="grid min-w-0 gap-1 text-xs">
        Muscle group
        <select
          className="min-h-11 min-w-0 rounded-xl border bg-background px-2 text-sm"
          value={muscle}
          onChange={(e) => onMuscle(e.target.value)}
        >
          <option value="">All muscles</option>
          {muscles.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-xs">
        Equipment
        <select
          className="min-h-11 min-w-0 rounded-xl border bg-background px-2 text-sm"
          value={gear}
          onChange={(e) => onEquipment(e.target.value)}
        >
          <option value="">All equipment</option>
          {equipment.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
