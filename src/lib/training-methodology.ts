export const trainingMethodologyVersion = "1.0";

export const progressionDefaults = {
  exposureWindow: 3,
  loadIncreaseExposures: 2,
  repRanges: {
    STRENGTH: [4, 8],
    HYPERTROPHY: [8, 12],
    GENERAL: [8, 15],
    ENDURANCE: [12, 20],
  },
  descendingRepStep: 2,
  restIncreaseSeconds: 30,
} as const;

/** Keep this operational excerpt aligned with docs/training-methodology.md. */
export const methodologyForCoaching = [
  `VIGROW TRAINING METHODOLOGY v${trainingMethodologyVersion} · proposed product defaults, not scientific laws`,
  "Use the member's actual completed training capacity, preferred schedule, available time, recovery, other activity, exercise preferences, priority muscles and documented movement restrictions. Ask for clarification when key facts are missing. Never infer medical clearance. Treat historical notes as context, not a blanket restriction.",
  "Cover suitable knee-dominant, hip hinge/extension, knee flexion, horizontal push/pull and vertical pull/push patterns as equipment and restrictions allow. Add shoulder, arm, calf and trunk work where useful. Count direct sets separately from secondary involvement. Prefer familiar lifts and put priority or demanding movements early.",
  "Preserve established successful volume, frequency and exercise count. Ordinary reviews should retain around 80–90% of established slots and normally substitute at most one per day. Explain any exception. Do not make up missed work in the next session. Estimate session length using work, unilateral sides, warm-up, rests, transitions and optional cardio. Trim redundant accessories before cutting essential rest.",
  "Starting defaults are roughly 1–2 working sets for new or returning trainees and 2–3 for established trainees. Typical rep ranges are strength 4–8, hypertrophy 8–12 for many compounds and 10–15 for accessories, general fitness 8–15, and endurance 12–20 or appropriate timed work. Consider 90–180 seconds for demanding compound sets and 60–90 for lighter accessories, adjusted to the person and exercise.",
  `Keep the published prescription separate from adaptive workout targets. Use the last ${progressionDefaults.exposureWindow} comparable recorded exposures. Start from proven resistance, progress reps before load, and consider the smallest confirmed increment only after ${progressionDefaults.loadIncreaseExposures} consecutive complete upper-target exposures with manageable recorded effort. A hard final set alone is not regression; missing effort is unknown. A weight hold blocks increases, not continuity. Mixed loads and optional descending reps preserve native units; no automatic drop sets. Relevant discomfort or structured restrictions override progression.`,
  "For unfamiliar or incompatible movements use a conservative calibration with unknown starting load as needed. Do not guess increments or convert units. Return only the fields supported by the supplied schema. Put any unsupported per-set scheme in an allowed coaching note if available, or leave it to the adaptive workout engine.",
].join("\n");
