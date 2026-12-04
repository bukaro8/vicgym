/** Additive catalogue release. Keep v1 baseline data and its checksum frozen. */
export const capabilityMuscles = [
  { slug: "trapezius", name: "Trapezius", groupName: "Back" },
  { slug: "hip-abductors", name: "Hip abductors", groupName: "Hips" },
  { slug: "serratus-anterior", name: "Serratus anterior", groupName: "Upper body" },
];
export const capabilityEquipment = [
  { slug: "flat-bench", name: "Flat bench", type: "BENCH" },
  // Preserve the existing adjustable bench identity.
  { slug: "incline-bench", name: "Adjustable bench", type: "BENCH" },
  { slug: "barbell", name: "Barbell", type: "BARBELL" },
  { slug: "weight-plates", name: "Weight plates", type: "PLATE" },
  { slug: "squat-rack-safeties", name: "Squat rack and safeties", type: "RACK" },
  { slug: "exercise-platform", name: "Stable exercise platform", type: "PLATFORM" },
] as const;
