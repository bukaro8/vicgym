import { posterExerciseSeed, posterExerciseMediaSeed } from "./poster-catalogue";

export type EquipmentTypeSeed =
  | "MACHINE"
  | "DUMBBELL"
  | "BARBELL"
  | "BODYWEIGHT"
  | "CARDIO"
  | "STEP";

export type MediaRoleSeed = "PRIMARY" | "REFERENCE";
export type RepModeSeed = "TOTAL" | "PER_SIDE";
export type LoadEntryModeSeed =
  | "STACK_TOTAL"
  | "TOTAL_LOAD"
  | "PER_DUMBBELL"
  | "BODYWEIGHT"
  | "NONE";
export type LoadTrackingTypeSeed =
  | "KILOGRAM"
  | "MACHINE_LEVEL"
  | "BODYWEIGHT"
  | "REPS_ONLY";

export const DEFAULT_TARGET_REPS = 12;
export const DEMO_SETS = 3;

export type EquipmentPhotoSeed = {
  filename: string;
  role: MediaRoleSeed;
  alt: string;
};

export type LocalExerciseMediaSeed = {
  exerciseSlug: string;
  filename: string;
  alt: string;
};

export type ExerciseDbMediaSeed = {
  exerciseSlug: string;
  externalId: string;
  sourceFilename: string;
  alt: string;
  sourceUrl?: string;
  videoUrl?: string;
};

export const localExerciseMediaSeed: LocalExerciseMediaSeed[] = [
  { exerciseSlug: "lying-dumbbell-triceps-extension", filename: "Dumbbell Triceps Extension Anatomy Panels.png", alt: "Lying dumbbell triceps extension shown in start and lowered positions" },
  { exerciseSlug: "reverse-grip-incline-dumbbell-press", filename: "ChatGPT Image Nov 25, 2026, 05_51_41 PM-2.png", alt: "Reverse grip incline dumbbell press" },
  { exerciseSlug: "incline-dumbbell-press", filename: "ChatGPT Image Nov 25, 2026, 05_51_42 PM-3.png", alt: "Incline dumbbell press" },
  { exerciseSlug: "dumbbell-chest-fly", filename: "ChatGPT Image Nov 25, 2026, 05_51_43 PM-4.png", alt: "Dumbbell chest fly on a flat bench" },
  { exerciseSlug: "incline-dumbbell-chest-fly", filename: "ChatGPT Image Nov 25, 2026, 05_51_45 PM-6.png", alt: "Incline dumbbell chest fly" },
  { exerciseSlug: "incline-bench-pulls", filename: "incline-bench-pulls.png", alt: "Chest-supported dumbbell pulls on an incline bench" },
  { exerciseSlug: "seated-incline-dumbbell-biceps-curl", filename: "seated-incline-dumbbell-biceps-curl.png", alt: "Seated incline dumbbell biceps curl" },
  { exerciseSlug: "incline-bench-reverse-fly", filename: "incline-bench-reverse-fly.png", alt: "Chest-supported dumbbell reverse fly on an incline bench" },
  { exerciseSlug: "dumbbell-chest-press", filename: "dumbbell-chest-press.png", alt: "Person performing a dumbbell chest press" },
  { exerciseSlug: "dumbbell-biceps-curl", filename: "Dumbbell Biceps Curl.png", alt: "Person performing a standing dumbbell biceps curl" },
  { exerciseSlug: "glute-bridge", filename: "Glute Bridge.png", alt: "Person performing a floor glute bridge" },
  { exerciseSlug: "standing-dumbbell-shoulder-press", filename: "Standing Dumbbell Shoulder Press.png", alt: "Person performing a standing dumbbell shoulder press" },
  { exerciseSlug: "step-up", filename: "Step-up.png", alt: "Person performing a step-up on an aerobic exercise platform" },
  { exerciseSlug: "renegade-row", filename: "renegade-row.png", alt: "Clean instructional illustration of a dumbbell renegade row" },
  { exerciseSlug: "dumbbell-thruster", filename: "dumbbell-thruster.png", alt: "Clean instructional illustration of a dumbbell thruster" },
  { exerciseSlug: "bodyweight-squat", filename: "bodyweight-squat.png", alt: "Grey anatomy illustration of a bodyweight squat" },
  { exerciseSlug: "calf-raises", filename: "calf-raises.png", alt: "Grey anatomy illustration of a calf raise" },
  { exerciseSlug: "dumbbell-front-raise", filename: "dumbbell-front-raise.png", alt: "Grey anatomy illustration of a dumbbell front raise" },
  { exerciseSlug: "dumbbell-squat", filename: "dumbbell-squat.png", alt: "Grey anatomy illustration of a dumbbell squat" },
  { exerciseSlug: "goblet-squat", filename: "goblet-squat.png", alt: "Grey anatomy illustration of a goblet squat" },
  { exerciseSlug: "dumbbell-lateral-raise", filename: "dumbbell-lateral-raise.png", alt: "Grey anatomy illustration of a dumbbell lateral raise" },
  { exerciseSlug: "dumbbell-reverse-fly", filename: "dumbbell-reverse-fly.png", alt: "Grey anatomy illustration of a dumbbell reverse fly" },
  { exerciseSlug: "dumbbell-romanian-deadlift", filename: "dumbbell-romanian-deadlift.png", alt: "Grey anatomy illustration of a dumbbell Romanian deadlift" },
  { exerciseSlug: "one-arm-dumbbell-row", filename: "one-arm-dumbbell-row.png", alt: "Grey anatomy illustration of a one-arm dumbbell row" },
  { exerciseSlug: "plank", filename: "plank.png", alt: "Grey anatomy illustration of a plank" },
  { exerciseSlug: "push-up", filename: "push-up.png", alt: "Grey anatomy illustration of a push-up" },
  { exerciseSlug: "reverse-lunge", filename: "reverse-lunge.png", alt: "Grey anatomy illustration of a reverse lunge" },
  { exerciseSlug: "v-up", filename: "v-up.png", alt: "Grey anatomy illustration of a V-up" },
];

// These derivatives are bundled in public/media/exercises. Keeping their
// metadata in the normal seed makes a fresh production database render the
// approved ExerciseDB movement images without a production API request.
export const exerciseDbMediaSeed: ExerciseDbMediaSeed[] = [
  ...posterExerciseMediaSeed,
  { exerciseSlug: "barbell-bent-over-row", externalId: "eZyBC3j", sourceFilename: "exercisedb-eZyBC3j-source", sourceUrl: "https://static.exercisedb.dev/media/eZyBC3j.gif", alt: "Barbell bent over row movement demonstration supplied by ExerciseDB" },
  { exerciseSlug: "barbell-deadlift", externalId: "ila4NZS", sourceFilename: "exercisedb-ila4NZS-source", sourceUrl: "https://static.exercisedb.dev/media/ila4NZS.gif", alt: "Barbell deadlift movement demonstration supplied by ExerciseDB" },
  { exerciseSlug: "hip-raises", externalId: "exr_41n2hnFD2bT6sruf", sourceFilename: "exercisedb-exr_41n2hnFD2bT6sruf-source", alt: "Sliding Floor Bridge Curl on Towel movement demonstration supplied by ExerciseDB", videoUrl: "https://cdn.exercisedb.dev/w/videos/UintDRh/41n2hnFD2bT6sruf__Sliding-Floor-Bridge-Curl-on-Towel_Thighs.mp4" },
  { exerciseSlug: "lying-leg-raises", externalId: "exr_41n2hq3Wm6ANkgUz", sourceFilename: "exercisedb-exr_41n2hq3Wm6ANkgUz-source", alt: "Lying Leg Raise and Hold movement demonstration supplied by ExerciseDB", videoUrl: "https://cdn.exercisedb.dev/w/videos/xm1Zyp9/41n2hq3Wm6ANkgUz__Lying-Leg-Raise-and-Hold_Hips.mp4" },
];

export type EquipmentSeed = {
  slug: string;
  name: string;
  type: EquipmentTypeSeed;
  notes: string;
  photos: EquipmentPhotoSeed[];
};

export const equipmentSeed: EquipmentSeed[] = [
  {
    slug: "triceps-press",
    name: "Triceps Press",
    type: "MACHINE",
    notes: "Life Fitness selectorized triceps press verified from its label and front view.",
    photos: [
      { filename: "20260830_141807.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Triceps Press machine with its name visible" },
      { filename: "20260830_141811.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Triceps Press machine" },
    ],
  },
  {
    slug: "chest-press",
    name: "Chest Press",
    type: "MACHINE",
    notes: "Life Fitness selectorized chest press verified from its label and front view.",
    photos: [
      { filename: "20260830_141816.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Chest Press machine with its name visible" },
      { filename: "20260830_141819.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Chest Press machine" },
    ],
  },
  {
    slug: "shoulder-press",
    name: "Shoulder Press",
    type: "MACHINE",
    notes: "Life Fitness selectorized shoulder press verified from its label and front view.",
    photos: [
      { filename: "20260830_141826.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Shoulder Press machine with its name visible" },
      { filename: "20260830_141830.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Shoulder Press machine" },
    ],
  },
  {
    slug: "squat-machine",
    name: "Squat machine",
    type: "MACHINE",
    notes: "Life Fitness selectorized squat machine verified from its label and platform view.",
    photos: [
      { filename: "20260830_141836.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Squat machine with its name visible" },
      { filename: "20260830_141840.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Squat machine platform and handles" },
    ],
  },
  {
    slug: "leg-extension",
    name: "Leg Extension",
    type: "MACHINE",
    notes: "Life Fitness selectorized leg extension verified across its label and machine views.",
    photos: [
      { filename: "20260830_141936.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Leg Extension machine with its name visible" },
      { filename: "20260830_141941.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Leg Extension machine" },
      { filename: "20260830_141850.jpg", role: "REFERENCE", alt: "Side view of the Leg Extension seat and shin pad" },
      { filename: "20260830_141846.jpg", role: "REFERENCE", alt: "Alternate close view of the Leg Extension label and mechanism" },
    ],
  },
  {
    slug: "lat-pulldown",
    name: "Lat Pulldown",
    type: "MACHINE",
    notes: "Life Fitness selectorized pulldown verified from the labelled machine and wider front view.",
    photos: [
      { filename: "20260830_141853.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Lat Pulldown machine with its name visible" },
      { filename: "20260830_141858.jpg", role: "REFERENCE", alt: "Wider front view of the Life Fitness Lat Pulldown machine" },
    ],
  },
  {
    slug: "biceps-curl",
    name: "Biceps Curl",
    type: "MACHINE",
    notes: "Life Fitness selectorized biceps curl verified from its label and front view.",
    photos: [
      { filename: "20260830_141904.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Biceps Curl machine with its name visible" },
      { filename: "20260830_141908.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Biceps Curl machine" },
    ],
  },
  {
    slug: "abdominal-machine",
    name: "Abdominal machine",
    type: "MACHINE",
    notes: "Life Fitness abdominal machine verified by the visible AB DOMINAL label in the main photograph.",
    photos: [
      { filename: "20260830_141918.jpg", role: "PRIMARY", alt: "Life Fitness Abdominal machine with its label visible beside the seat" },
    ],
  },
  {
    slug: "seated-leg-curl",
    name: "Seated Leg Curl",
    type: "MACHINE",
    notes: "Life Fitness selectorized seated leg curl verified from its label and front view.",
    photos: [
      { filename: "20260830_141928.jpg", role: "PRIMARY", alt: "Side view of the Life Fitness Seated Leg Curl machine with its name visible" },
      { filename: "20260830_141931.jpg", role: "REFERENCE", alt: "Front view of the Life Fitness Seated Leg Curl machine" },
    ],
  },
  {
    slug: "dumbbells",
    name: "Dumbbells / dumbbell rack",
    type: "DUMBBELL",
    notes: "Multi-tier dumbbell rack visible in the free-weights area.",
    photos: [
      { filename: "20260830_141924.jpg", role: "PRIMARY", alt: "Three-tier rack of dumbbells in front of a wall mirror" },
    ],
  },
  {
    slug: "treadmill",
    name: "Treadmill",
    type: "CARDIO",
    notes: "Life Fitness treadmill shown from the user position.",
    photos: [
      { filename: "20260830_141948.jpg", role: "PRIMARY", alt: "Life Fitness treadmill deck, rails and console" },
    ],
  },
  {
    slug: "exercise-bikes",
    name: "Exercise bikes",
    type: "CARDIO",
    notes: "Upright and recumbent exercise bikes visible together in the cardio area.",
    photos: [
      { filename: "20260830_141959.jpg", role: "PRIMARY", alt: "Upright and recumbent exercise bikes in the gym cardio area" },
    ],
  },
  {
    slug: "ellipticals-cross-trainers",
    name: "Ellipticals / cross-trainers",
    type: "CARDIO",
    notes: "Multiple Life Fitness cross-trainers visible from the front and side.",
    photos: [
      { filename: "20260830_142004.jpg", role: "PRIMARY", alt: "Row of Life Fitness elliptical cross-trainers" },
    ],
  },
  {
    slug: "studio-accessories",
    name: "Studio/bodyweight accessories",
    type: "STEP",
    notes: "Studio bars, plates and step platforms shown together; no rack or other barbell station is inferred.",
    photos: [
      { filename: "20260830_142012.jpg", role: "PRIMARY", alt: "Studio bars, coloured plates and stacked step platforms" },
    ],
  },
];

export const muscleSeed = [
  { slug: "chest", name: "Chest", groupName: "Upper body" },
  { slug: "triceps", name: "Triceps", groupName: "Arms" },
  { slug: "anterior-deltoids", name: "Anterior deltoids", groupName: "Shoulders" },
  { slug: "lateral-deltoids", name: "Lateral deltoids", groupName: "Shoulders" },
  { slug: "posterior-deltoids", name: "Posterior deltoids", groupName: "Shoulders" },
  { slug: "lats", name: "Lats", groupName: "Back" },
  { slug: "biceps", name: "Biceps", groupName: "Arms" },
  { slug: "upper-back", name: "Upper back", groupName: "Back" },
  { slug: "quadriceps", name: "Quadriceps", groupName: "Legs" },
  { slug: "glutes", name: "Glutes", groupName: "Hips" },
  { slug: "hamstrings", name: "Hamstrings", groupName: "Legs" },
  { slug: "calves", name: "Calves", groupName: "Legs" },
  { slug: "abdominals", name: "Abdominals", groupName: "Core" },
  { slug: "obliques", name: "Obliques", groupName: "Core" },
  { slug: "lower-back", name: "Lower back", groupName: "Back" },
  { slug: "forearms", name: "Forearms", groupName: "Arms" },
  { slug: "hip-flexors", name: "Hip flexors", groupName: "Hips" },
  { slug: "adductors", name: "Adductors", groupName: "Legs" },
] as const;

export type ExerciseSeed = {
  defaultRestSeconds?: number;
  slug: string;
  name: string;
  equipmentSlug: string | null;
  primaryMuscle: string;
  secondaryMuscles: string[];
  repMode: RepModeSeed;
  loadEntryMode: LoadEntryModeSeed;
  loadTrackingType: LoadTrackingTypeSeed;
  instructions?: string;
  techniqueGuidance?: string;
  equipmentRequirements?: string[];
};

const machineLevel = "MACHINE_LEVEL" as const;
const kilogram = "KILOGRAM" as const;
const bodyweight = "BODYWEIGHT" as const;
const repsOnly = "REPS_ONLY" as const;

export const exerciseSeed: ExerciseSeed[] = [
  { slug: "incline-bench-pulls", name: "Incline Bench Pulls", equipmentSlug: "dumbbells", primaryMuscle: "upper-back", secondaryMuscles: ["lats", "posterior-deltoids", "biceps"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 75 , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  { slug: "seated-incline-dumbbell-biceps-curl", name: "Seated Incline Dumbbell Biceps Curl", equipmentSlug: "dumbbells", primaryMuscle: "biceps", secondaryMuscles: ["forearms"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 60 , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  { slug: "lying-dumbbell-triceps-extension", name: "Lying Dumbbell Triceps Extension", equipmentSlug: "dumbbells", primaryMuscle: "triceps", secondaryMuscles: ["forearms"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 60, instructions: "Lie on a flat bench with dumbbells above the chest, palms facing each other. Keeping upper arms mostly still, bend the elbows to lower the weights beside the head, then extend the elbows to return.", techniqueGuidance: "Keep shoulders stable and wrists stacked over elbows; use a controlled, comfortable range. Avoid flaring the elbows or letting weights drift over the face." , equipmentRequirements: ["a pair of dumbbells", "a flat weight bench"] },
  { slug: "reverse-grip-incline-dumbbell-press", name: "Reverse Grip Incline Dumbbell Press", equipmentSlug: "dumbbells", primaryMuscle: "chest", secondaryMuscles: ["triceps", "anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 90, instructions: "Set an adjustable bench to a modest incline. Lie back with feet planted and hold dumbbells above the upper chest using a supinated grip (palms facing you). Lower with control toward the upper chest, then press up smoothly.", techniqueGuidance: "Use a light, manageable load while learning the grip. Keep wrists neutral, elbows comfortably tucked and shoulder blades supported; stop if the grip or shoulder position feels unstable." , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  { slug: "incline-dumbbell-press", name: "Incline Dumbbell Press", equipmentSlug: "dumbbells", primaryMuscle: "chest", secondaryMuscles: ["triceps", "anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 90, instructions: "Set an adjustable bench to a modest incline, lie back with feet planted, and hold dumbbells over the upper chest with palms facing forward. Lower to a comfortable depth, then press back up smoothly.", techniqueGuidance: "Keep shoulder blades supported and wrists stacked over elbows. Avoid bouncing, excessive back arch, or painful range." , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  { slug: "dumbbell-chest-fly", name: "Dumbbell Chest Fly", equipmentSlug: "dumbbells", primaryMuscle: "chest", secondaryMuscles: ["anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 60, instructions: "Lie on a flat bench with dumbbells above the chest and a slight, fixed bend in the elbows. Open the arms in a wide arc to a gentle chest stretch, then bring the dumbbells together above the chest.", techniqueGuidance: "Choose a lighter load than for pressing. Keep the elbow bend and shoulder position steady; do not lower beyond a comfortable stretch or turn the movement into a press." , equipmentRequirements: ["a pair of dumbbells", "a flat weight bench"] },
  { slug: "incline-dumbbell-chest-fly", name: "Incline Dumbbell Chest Fly", equipmentSlug: "dumbbells", primaryMuscle: "chest", secondaryMuscles: ["anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 60, instructions: "Set an adjustable bench to a modest incline. Lie back holding dumbbells above the upper chest with a slight, fixed elbow bend. Open the arms in a controlled arc, then bring the dumbbells together above the chest.", techniqueGuidance: "Use a light load, keep shoulders supported and elbows softly bent, and limit depth to a comfortable chest stretch. Avoid bouncing or turning the fly into a press." , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  { slug: "incline-bench-reverse-fly", name: "Incline Bench Reverse Fly", equipmentSlug: "dumbbells", primaryMuscle: "posterior-deltoids", secondaryMuscles: ["upper-back"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram, defaultRestSeconds: 60 , equipmentRequirements: ["a pair of dumbbells", "an adjustable incline bench"] },
  ...posterExerciseSeed,
  { slug: "triceps-press", name: "Triceps Press", equipmentSlug: "triceps-press", primaryMuscle: "triceps", secondaryMuscles: [], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "chest-press", name: "Chest Press", equipmentSlug: "chest-press", primaryMuscle: "chest", secondaryMuscles: ["triceps", "anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "shoulder-press", name: "Shoulder Press", equipmentSlug: "shoulder-press", primaryMuscle: "anterior-deltoids", secondaryMuscles: ["lateral-deltoids", "triceps"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "machine-squat", name: "Machine Squat", equipmentSlug: "squat-machine", primaryMuscle: "quadriceps", secondaryMuscles: ["glutes", "hamstrings"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "leg-extension", name: "Leg Extension", equipmentSlug: "leg-extension", primaryMuscle: "quadriceps", secondaryMuscles: [], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "lat-pulldown", name: "Lat Pulldown", equipmentSlug: "lat-pulldown", primaryMuscle: "lats", secondaryMuscles: ["biceps", "upper-back"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "biceps-curl", name: "Biceps Curl", equipmentSlug: "biceps-curl", primaryMuscle: "biceps", secondaryMuscles: ["forearms"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "machine-abdominal-crunch", name: "Machine Abdominal Crunch", equipmentSlug: "abdominal-machine", primaryMuscle: "abdominals", secondaryMuscles: ["obliques"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "seated-leg-curl", name: "Seated Leg Curl", equipmentSlug: "seated-leg-curl", primaryMuscle: "hamstrings", secondaryMuscles: ["calves"], repMode: "TOTAL", loadEntryMode: "STACK_TOTAL", loadTrackingType: machineLevel },
  { slug: "dumbbell-chest-press", name: "Dumbbell Chest Press", equipmentSlug: "dumbbells", primaryMuscle: "chest", secondaryMuscles: ["triceps", "anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "goblet-squat", name: "Goblet Squat", equipmentSlug: "dumbbells", primaryMuscle: "quadriceps", secondaryMuscles: ["glutes", "hamstrings"], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "dumbbell-romanian-deadlift", name: "Dumbbell Romanian Deadlift", equipmentSlug: "dumbbells", primaryMuscle: "hamstrings", secondaryMuscles: ["glutes", "lower-back", "forearms"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "one-arm-dumbbell-row", name: "One-arm Dumbbell Row", equipmentSlug: "dumbbells", primaryMuscle: "lats", secondaryMuscles: ["upper-back", "biceps", "forearms"], repMode: "PER_SIDE", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "standing-dumbbell-shoulder-press", name: "Standing Dumbbell Shoulder Press", equipmentSlug: "dumbbells", primaryMuscle: "anterior-deltoids", secondaryMuscles: ["lateral-deltoids", "triceps"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "dumbbell-biceps-curl", name: "Dumbbell Biceps Curl", equipmentSlug: "dumbbells", primaryMuscle: "biceps", secondaryMuscles: ["forearms"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "dumbbell-lateral-raise", name: "Dumbbell Lateral Raise", equipmentSlug: "dumbbells", primaryMuscle: "lateral-deltoids", secondaryMuscles: ["anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "PER_DUMBBELL", loadTrackingType: kilogram },
  { slug: "barbell-bent-over-row", name: "Barbell Bent Over Row", equipmentSlug: "studio-accessories", primaryMuscle: "upper-back", secondaryMuscles: ["lats", "biceps", "forearms", "lower-back"], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "barbell-deadlift", name: "Barbell Deadlift", equipmentSlug: "studio-accessories", primaryMuscle: "glutes", secondaryMuscles: ["hamstrings", "lower-back", "quadriceps", "forearms"], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "push-up", name: "Push-up", equipmentSlug: null, primaryMuscle: "chest", secondaryMuscles: ["triceps", "anterior-deltoids"], repMode: "TOTAL", loadEntryMode: "BODYWEIGHT", loadTrackingType: bodyweight },
  { slug: "bodyweight-squat", name: "Bodyweight Squat", equipmentSlug: null, primaryMuscle: "quadriceps", secondaryMuscles: ["glutes", "hamstrings"], repMode: "TOTAL", loadEntryMode: "BODYWEIGHT", loadTrackingType: bodyweight },
  { slug: "reverse-lunge", name: "Reverse Lunge", equipmentSlug: null, primaryMuscle: "quadriceps", secondaryMuscles: ["glutes", "hamstrings"], repMode: "PER_SIDE", loadEntryMode: "BODYWEIGHT", loadTrackingType: bodyweight },
  { slug: "glute-bridge", name: "Glute Bridge", equipmentSlug: "dumbbells", primaryMuscle: "glutes", secondaryMuscles: ["hamstrings"], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "step-up", name: "Step-up", equipmentSlug: "studio-accessories", primaryMuscle: "quadriceps", secondaryMuscles: ["glutes", "hamstrings"], repMode: "PER_SIDE", loadEntryMode: "NONE", loadTrackingType: repsOnly },
  { slug: "hip-raises", name: "Hip Raises", equipmentSlug: "dumbbells", primaryMuscle: "glutes", secondaryMuscles: ["hamstrings", "lower-back"], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "calf-raises", name: "Calf Raises", equipmentSlug: "dumbbells", primaryMuscle: "calves", secondaryMuscles: [], repMode: "TOTAL", loadEntryMode: "TOTAL_LOAD", loadTrackingType: kilogram },
  { slug: "plank", name: "Plank", equipmentSlug: null, primaryMuscle: "abdominals", secondaryMuscles: ["obliques"], repMode: "TOTAL", loadEntryMode: "BODYWEIGHT", loadTrackingType: bodyweight },
  { slug: "lying-leg-raises", name: "Lying Leg Raises", equipmentSlug: null, primaryMuscle: "abdominals", secondaryMuscles: ["hip-flexors"], repMode: "TOTAL", loadEntryMode: "BODYWEIGHT", loadTrackingType: bodyweight },
];

export const demoProgrammeSeed = {
  slug: "demo-four-day",
  name: "Demo four-day programme",
  notice: "Demo programme — not training advice.",
  version: 1,
  days: [
    {
      slug: "demo-upper-a",
      name: "Demo Upper A",
      exercises: ["chest-press", "lat-pulldown", "shoulder-press", "triceps-press", "biceps-curl"],
    },
    {
      slug: "demo-lower-a",
      name: "Demo Lower A",
      exercises: ["machine-squat", "leg-extension", "seated-leg-curl", "machine-abdominal-crunch", "bodyweight-squat"],
    },
    {
      slug: "demo-upper-b",
      name: "Demo Upper B",
      exercises: ["one-arm-dumbbell-row", "standing-dumbbell-shoulder-press", "push-up", "dumbbell-biceps-curl", "dumbbell-lateral-raise"],
    },
    {
      slug: "demo-lower-b",
      name: "Demo Lower B",
      exercises: ["goblet-squat", "dumbbell-romanian-deadlift", "reverse-lunge", "glute-bridge", "step-up"],
    },
  ],
} as const;

export function mediaStem(equipmentSlug: string, filename: string): string {
  return `/media/equipment/${equipmentSlug}/${filename.replace(/\.jpg$/i, "")}`;
}

export function localExerciseMediaStem(exerciseSlug: string, filename: string): string {
  return `/media/exercises/${exerciseSlug}/${filename.replace(/\.(?:jpg|jpeg|png)$/i, "")}`;
}
