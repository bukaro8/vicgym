export type DuplicateExercise = {
  id: string;
  slug: string;
  name: string;
  aliases?: string[];
  movementPattern?: string | null;
  variationTags?: string[];
  currentRevisionId: string | null;
  updatedAt?: string;
  equipmentTypes: string[];
  equipmentSlugs: string[];
  mediaChecksums: string[];
  measurementType?: string;
  repMode: string;
  loadTrackingType: string;
  loadEntryMode: string;
  loadMultiplier: string | number;
};
export type DuplicateCandidate = {
  pairKey: string;
  leftId: string;
  rightId: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  reasons: string[];
  fingerprint: string;
};
export function compareExercisePair(
  first: DuplicateExercise,
  second: DuplicateExercise,
): DuplicateCandidate {
  const [a, b] = [first, second].sort((x, y) => x.id.localeCompare(y.id));
  return {
    pairKey: `${a.id}:${b.id}`,
    leftId: a.id,
    rightId: b.id,
    confidence: "LOW",
    reasons: ["Administrator selected this pair for comparison"],
    fingerprint: JSON.stringify([
      "v1",
      a.currentRevisionId,
      b.currentRevisionId,
      a.updatedAt,
      b.updatedAt,
      a.mediaChecksums,
      b.mediaChecksums,
    ]),
  };
}
export function normaliseExerciseName(value: string) {
  return value
    .toLowerCase()
    .replace(/\bdb\b/g, "dumbbell")
    .replace(/\bbb\b/g, "barbell")
    .replace(/press[- ]?ups?/g, "push up")
    .replace(/\brdl\b/g, "romanian deadlift")
    .replace(/push[- ]?ups?/g, "push up")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((s) =>
      /flies|flyes/.test(s)
        ? "fly"
        : /sses$/.test(s)
          ? s.slice(0, -2)
          : /s$/.test(s) && !/ss$|biceps$|triceps$/.test(s)
            ? s.slice(0, -1)
            : s,
    )
    .sort()
    .join(" ");
}
export function movementClassification(
  exercise: Pick<
    DuplicateExercise,
    "name" | "movementPattern" | "variationTags"
  >,
) {
  const name = exercise.name.toLowerCase();
  const pattern =
    exercise.movementPattern ||
    (/wrist.*curl/.test(name)
      ? "wrist-curl"
      : /leg.*curl/.test(name)
        ? "leg-curl"
        : /curl/.test(name)
          ? "biceps-curl"
          : /deadlift/.test(name)
            ? "deadlift"
            : /squat/.test(name)
              ? "squat"
              : /\brows?\b/.test(name)
                ? "row"
                : /reverse.*fly|rear.*fly/.test(name)
                  ? "rear-fly"
                  : /fly/.test(name)
                    ? "chest-fly"
                    : /shoulder.*press|overhead.*press/.test(name)
                      ? "overhead-press"
                      : /press/.test(name)
                        ? "chest-press"
                        : /push.?up/.test(name)
                          ? "push-up"
                          : /calf.*raise/.test(name)
                            ? "calf-raise"
                            : /hip.*thrust/.test(name)
                              ? "hip-thrust"
                              : /plank/.test(name)
                                ? "plank"
                                : "");
  const tags = new Set(exercise.variationTags ?? []);
  for (const tag of [
    "incline",
    "decline",
    "seated",
    "standing",
    "hammer",
    "reverse",
    "romanian",
    "sumo",
    "alternating",
    "front",
    "back",
    "side",
    "wide",
    "close",
    "narrow",
    "diamond",
    "easy",
    "balancing",
    "kick",
    "reach",
    "rotation",
    "twist",
    "jump",
    "walking",
    "stiff",
    "straight",
    "overhead",
    "high",
    "low",
    "left",
    "right",
  ])
    if (new RegExp(`\\b${tag}\\b`).test(name)) tags.add(tag);
  if (/kneel|\bknee\b/.test(name)) tags.add("kneeling");
  if (/\bleg[ -]?raise|\bleg[ -]?lift/.test(name)) tags.add("leg-lift");
  if (/single[ -]?(arm|leg)|one[ -]?(arm|leg)|unilateral/.test(name))
    tags.add("unilateral");
  // Retain every other movement modifier: burpees, scapular, pike, ATG, palms-up,
  // palms-down, floor, etc. Similar base movements alone are not duplicate evidence.
  const core = new Set([
    ...pattern.split("-"),
    "dumbbell",
    "barbell",
    "bodyweight",
    "machine",
    "exercise",
    "and",
    "with",
    "on",
    "the",
    "a",
  ]);
  if (pattern === "chest-press") core.add("bench");
  if (pattern === "biceps-curl") {
    core.add("bicep");
    core.add("arm");
  }
  if (pattern === "hip-thrust") core.add("bench");
  for (const token of normaliseExerciseName(name).split(" "))
    if (token && !core.has(token))
      tags.add(/^kneel/.test(token) ? "kneeling" : token);
  return { pattern, tags: [...tags].sort() };
}
export function sameMeasurement(
  a: Pick<
    DuplicateExercise,
    | "measurementType"
    | "repMode"
    | "loadTrackingType"
    | "loadEntryMode"
    | "loadMultiplier"
  >,
  b: Pick<
    DuplicateExercise,
    | "measurementType"
    | "repMode"
    | "loadTrackingType"
    | "loadEntryMode"
    | "loadMultiplier"
  >,
) {
  return (
    (a.measurementType ?? "REPETITIONS") ===
      (b.measurementType ?? "REPETITIONS") &&
    a.repMode === b.repMode &&
    a.loadTrackingType === b.loadTrackingType &&
    a.loadEntryMode === b.loadEntryMode &&
    Number(a.loadMultiplier) === Number(b.loadMultiplier)
  );
}
const similarity = (a: string, b: string) => {
  const x = new Set(a.split(" ")),
    y = new Set(b.split(" "));
  return [...x].filter((v) => y.has(v)).length / new Set([...x, ...y]).size;
};
const gear = (e: DuplicateExercise) =>
  [
    ...new Set(
      e.equipmentTypes.filter((t) =>
        ["DUMBBELL", "BARBELL", "MACHINE", "BODYWEIGHT", "CARDIO"].includes(t),
      ),
    ),
  ]
    .sort()
    .join() ||
  (["BODYWEIGHT", "REPS_ONLY"].includes(e.loadTrackingType)
    ? "BODYWEIGHT"
    : "UNKNOWN");
export function detectDuplicateExercises(
  exercises: DuplicateExercise[],
): DuplicateCandidate[] {
  const pairs: DuplicateCandidate[] = [];
  const ordered = [...exercises].sort((a, b) => a.id.localeCompare(b.id));
  const prepared = new Map(
    ordered.map((e) => [
      e.id,
      {
        classification: movementClassification(e),
        names: [e.name, ...(e.aliases ?? [])].map(normaliseExerciseName),
        gear: gear(e),
      },
    ]),
  );
  for (let i = 0; i < ordered.length; i++)
    for (let j = i + 1; j < ordered.length; j++) {
      const a = ordered[i],
        b = ordered[j],
        first = prepared.get(a.id)!,
        second = prepared.get(b.id)!,
        left = first.classification,
        right = second.classification;
      const namesA = first.names,
        namesB = second.names;
      const exact = namesA.some((n) => namesB.includes(n));
      const sharedMedia = a.mediaChecksums.some((hash) =>
        b.mediaChecksums.includes(hash),
      );
      const sameGear = first.gear === second.gear && first.gear !== "UNKNOWN";
      const sameVariation = left.tags.join() === right.tags.join();
      const sameMovement = !!left.pattern && left.pattern === right.pattern;
      const score = Math.max(
        ...namesA.flatMap((n) => namesB.map((m) => similarity(n, m))),
      );
      if (
        !sharedMedia &&
        !exact &&
        !(sameGear && sameVariation && sameMovement && score >= 0.5) &&
        !(sameGear && sameVariation && score >= 0.75)
      )
        continue;
      const reasons: string[] = [];
      if (exact) reasons.push("Equivalent name or alternative name");
      else if (score >= 0.5) reasons.push("Similar exercise names");
      if (sharedMedia)
        reasons.push(
          "Identical uploaded media checksum (supporting evidence only)",
        );
      if (sameMovement) reasons.push(`Movement: ${left.pattern}`);
      if (!sameGear) reasons.push("Equipment differs or is incomplete");
      if (!sameVariation) reasons.push("Exercise variations differ");
      if (!sameMeasurement(a, b))
        reasons.push("Measurement conventions differ; merge blocked");
      if (
        [...a.equipmentSlugs].sort().join() !==
        [...b.equipmentSlugs].sort().join()
      )
        reasons.push("Required equipment lists differ");
      const confidence =
        exact && sameGear && sameVariation && sameMeasurement(a, b)
          ? "HIGH"
          : sameGear &&
              sameVariation &&
              sameMeasurement(a, b) &&
              (score >= 0.75 || (sameMovement && score >= 0.5))
            ? "MEDIUM"
            : "LOW";
      pairs.push({
        pairKey: `${a.id}:${b.id}`,
        leftId: a.id,
        rightId: b.id,
        confidence,
        reasons,
        fingerprint: JSON.stringify([
          "v1",
          a.currentRevisionId,
          b.currentRevisionId,
          a.updatedAt,
          b.updatedAt,
          a.mediaChecksums,
          b.mediaChecksums,
        ]),
      });
    }
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return pairs.sort(
    (a, b) =>
      rank[a.confidence] - rank[b.confidence] ||
      a.pairKey.localeCompare(b.pairKey),
  );
}
