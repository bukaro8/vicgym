# ViGrow — Training Methodology & Progression Engine

**Version:** 1.0 draft for approval\
**Date:** 25 December 2026\
**Audience:** Product owner, Codex developers and external AI programme reviewers\
**Scope:** General resistance training for adults; not rehabilitation or medical clearance.

## 1. Product philosophy

Training that grows with you. ViGrow should construct a sustainable routine and then adapt the prescription to demonstrated performance. The member should simply train, record the result and rate effort. The same training methodology must govern the programme creator, external coaching review and automatic progression engine.

The published programme defines structure and intent. The adaptive engine proposes the next working resistance and targets without rewriting that programme. Member decisions, safety constraints and equipment availability take priority. Preserve all history.

Use deterministic rules; do not make AI calls during workouts. External AI may help administrators design or review programmes, but must follow this specification and current catalogue/schema.

## 2. Research foundation and product inspiration

### Scientific findings

- The 2026 ACSM position stand synthesised 137 reviews involving more than 30,000 participants. Resistance training improves strength and muscle size across a range of prescriptions. Higher loads favour maximal strength; greater weekly training volume supports hypertrophy. Reaching muscular failure is not necessary for adaptation. [1]
- An eight-week controlled study by Plotkin et al. found that raising repetitions or raising resistance can both support muscular adaptation. This supports a flexible double-progression approach; the study does not establish one universally optimal set-by-set sequence. [2]
- When weekly volume is comparable, full-body and split routines have similar outcomes for strength and hypertrophy. Choose the schedule that fits the person. [3]
- Drop sets can save time but have not shown a clear hypertrophy advantage over traditional sets in the available trials. [4]
- Rest research suggests that avoiding very short rest may modestly benefit hypertrophy, with considerable uncertainty about the optimum. Rest should support the quality of subsequent sets. [5]

### Gravl: public product principles, not a reconstruction

Gravl publicly describes tailoring training to goals, available equipment and personal characteristics; adjusting subsequent loads from actual training and effort; considering exercise order; and offering both fixed routines and recovery-informed scheduling. [6–9] These are useful product ideas, not proof that its internal algorithm is scientifically optimal. Its proprietary implementation is not known to ViGrow.

ViGrow's independent choices: a stable programme, per-set effort, transparent recommendations, optional progression holds, offline operation and no recurring AI cost.

### Evidence versus implementation

All numeric thresholds below are **proposed ViGrow v1 defaults**, not scientific laws or claims about Gravl's internal rules. Make the parameters versioned and configurable where practical. Validate during real workouts before adjusting. Prior user preferences and successful performance outrank generic defaults.

## 3. Member profile and programme inputs

Before creating a routine, establish:

- Goal: muscle growth, strength, general fitness, or muscular endurance.
- Experience and recent actual training capacity, not just self-reported experience.
- Available training days, preferred days, time per session, available recovery and other activity.
- Priority muscle groups, preferences, disliked/excluded exercises, equipment available and verified resistance increments.
- Physical restrictions, affected movements, current symptoms or relevant professional guidance. Do not infer medical clearance from a training log.
- Existing routine, recent volume and comparable performance if available.

If critical information is missing, ask the administrator/member. Do not invent equipment, machine levels, weights or restrictions. Use a conservative calibration session for new movements without a valid baseline.

## 4. Routine construction

### 4.1 Choose a sustainable weekly structure

Suggested starting choices (not mandatory):
- 2 days: full-body A/B.
- 3 days: full-body A/B/C by default, or another balanced split if preferred.
- 4 days: upper/lower twice, or full-body with alternating emphasis and appropriately distributed volume.
- 5+ days: consider a split with sensible distribution and recovery; do not assume higher frequency is better.

Follow actual preferred frequency. A missed session does not justify cramming its work into the next workout. Offer a reschedule or review if adherence repeatedly differs from plan. A recovery estimate from training logs is only a heuristic; do not present a fabricated physiological recovery percentage.

### 4.2 Cover major movement patterns

Across the week, where equipment and restrictions allow:

- Knee-dominant lower body (squats, split squats or leg extension).
- Hip hinge / hip extension and knee flexion (RDL, hip raises, leg curl).
- Horizontal pushing and pulling (presses and rows).
- Vertical pulling and, if suitable, vertical pushing.
- Lateral/posterior shoulder work, biceps, triceps, calves and trunk as appropriate.

Prioritise the user's goals but preserve balance. The catalogue's primary and secondary muscle classifications inform coverage; count direct working sets separately from secondary involvement. Do not sum secondary involvement as if each were an independent full direct set. An exercise's muscle label alone does not establish substitution equivalence.

### 4.3 Exercise selection and stability

1. Filter to exercises that are available, permitted and technically appropriate.
2. Select movements to cover the required patterns and priority muscles.
3. Prefer familiar, successful exercises with measurable progression.
4. Put priority or demanding technical/compound exercises early; alternate upper/lower or push/pull where practical.
5. Add accessory work only when needed and time permits.

In an established programme retain at least roughly 80–90% of exercise slots during ordinary reviews; normally no more than one substitute per day. A meaningful change in goals, equipment, safety or member preferences can justify more. Do not rotate exercises merely because a new version is being created. Use compatible history to initialise replacements; otherwise leave starting load unknown and calibrate.

### 4.4 Volume, repetitions and rest

Practical initial defaults, adjusted to user history and recovery:

- New or returning trainees: approximately 1–2 working sets per movement initially; increase gradually if tolerated. Established trainees: usually 2–3 working sets per movement.
- Hypertrophy: roughly 8–12 reps for many compound movements and 10–15 for accessories; other suitable ranges may be used. Start with manageable weekly volume, e.g. 6–10 direct sets for a priority muscle, and consider around 10–15 when appropriate. Do not treat these as universal minimums or ceilings.
- Strength: commonly 4–8 repetitions for experienced trainees on suitable movements; favour controlled execution and adequate rest rather than automatically prescribing maximum efforts.
- General fitness: commonly 8–15 repetitions. Endurance: often 12–20 or appropriate timed work.
- Rest: typically 90–180 seconds for demanding compound sets, 60–90 seconds for lighter accessory sets; longer when needed. Respect the user's configured rest limits and session length, but explain trade-offs rather than sacrificing technique.
- Preserve established successful volume, frequency and exercise count unless the member, performance or recovery justifies a change. For example, an established trainee completing ten exercises in a 90-minute session does not need to be reset to six. Avoid mandating ten for every person.
- Estimate session duration from sets, rep duration, unilateral sides, configured rests, warm-up, transitions and optional cardio. If too long, trim redundant accessories or adjust volume, not essential rest. Timer targets are not measured recovery.

Warm-ups are separate from working sets. Keep the existing quick logging workflow; optional warm-up classification can be available outside the standard effort dialogue.

## 5. Adaptive progression: operational specification

### 5.1 Data model and comparability

Separate:
- **Published prescription:** immutable version, exercise, position, number of sets, target reps/duration, starting load and rest.
- **Adaptive recommendation:** temporary proposed working resistance, per-set targets, rest and reason, with methodology version.
- **Actual performance:** completed set records, load, unit/entry mode, reps or duration, ordered effort, notes and relevant safety flag.

Retrieve the latest three *valid exercise exposures* before the current workout, across training days/programme versions, ordered by actual chronology. Skip empty sessions, skipped exercises, incomplete sets and warm-ups. A partially recorded exercise can inform last observed working load but cannot count as a complete successful progression exposure. Do not treat missing effort as Easy.

Compare the same member, exercise identity and compatible revision/movement setup, measurement type and entry convention. Do not convert a selector level to kilograms; do not compare total load to per-dumbbell load without verified conversion; distinguish unilateral and bilateral variants, fixed-selector additional resistance and bodyweight/duration entries. Never borrow another member's data. Do not treat merely creating a programme as exercise exposure.

Consider changed set count, repetition targets, position/order and rest as context: materially different prescriptions may reduce confidence. Do not discard useful history simply because the programme version changed.

### 5.2 Effort

Keep three large, one-tap choices after each working set:
- Easy: several further technically sound repetitions felt possible.
- Moderate: challenging, with a small reserve.
- Hard: close to the individual's limit while form remains acceptable.

These are qualitative categories, not exact measured repetitions in reserve or a numerical physiological scale. Dismiss with X to leave effort unrated, preserving the completed set. Optional discomfort and personal notes live outside the normal dialogue.

Interpret patterns, not averages alone. Easy / Moderate / Hard can be normal accumulating fatigue. A hard final set alone does not establish failure, regression or a need for more rest.

### 5.3 Decision order (deterministic v1)

Evaluate after each valid exposure; present the latest suggestion at the next exercise start. Keep a recommendation stable during a workout unless the member explicitly requests recalculation or a safety issue occurs. Recompute from actual results, not acceptance alone.

1. **Safety first.** Relevant pain, instability or explicit restriction: suppress increases, surface the reason, offer stopping or adjustment as appropriate. Do not encourage training through pain. A historical injury note alone is not a global ban; if relevance is uncertain, request clarification. An explicit exercise-specific hold blocks upward resistance changes; it is not medical clearance to use a prior heavier load, and does not inherently reset to the old published weight. Never automatically escalate past a safer member-defined limit.
2. **Choose baseline.** Prefer latest suitable completed working resistance with demonstrated reps and effort; preserve mixed-load patterns where appropriate. A single unusually heavy top set is not proof of a sustainable working load. If history is missing or unsafe/incompatible, use a conservative prescribed baseline or request calibration. Explain any lower-load fallback and keep last performance visible.
3. **Increase reps** at the established load when target completion and effort support it, while still within the configured range. Start with one additional rep on one or more suitable sets; no forced extra reps or training to failure.
4. **Increase resistance** only with sufficient comparable evidence. Proposed initial rule: at least two consecutive complete exposures at the same working load achieving the upper target per set, with recent effort recorded and manageable (Easy/Moderate, no Hard in these qualifying exposures), no unresolved pain/hold/equipment issue. Use the smallest confirmed suitable available increment, otherwise remain at current resistance and ask/allow manual selection. Re-enter toward the lower end of the range at the new weight. This is intentionally conservative and subject to review.
5. **Maintain** when performance is stable, effort is moderate, or the final set is Hard but targets remain achievable. Do not increase merely because time passed.
6. **Adjust reps/rest** when later sets repeatedly lose reps alongside rising effort. Use attainable targets or a small rest increase within constraints (e.g. 15–30 seconds). Do not cut rest to create artificial progression. A rest adjustment is a suggestion, not proof of recovery.
7. **Consider reduced resistance or volume** when repeated comparable misses, high effort across sets, or poor recovery indicate the existing demand is unsuitable. Avoid acting on an isolated bad day unless safety requires it. Use a confirmed smaller resistance or an explicitly approved workload adjustment.
8. **Insufficient evidence:** maintain a suitable baseline and collect data. Do not imply readiness from missing ratings.

### 5.4 Double progression with optional descending targets

For a suitable exercise with a configured 8–12 range and three working sets, uniform targets or a descending pattern can be used. Descending targets are a practical preference to accommodate fatigue, not a proven superior method. Do not impose them universally.

Illustrative progression with a safe established load:
- Exposure A: 18 kg per dumbbell; targets 12/10/8; actual 12/10/8.
- Exposure B: same load; targets 12/11/9, if prior effort supports this.
- Exposure C: same load; targets 12/12/10 or 12/12/11 as tolerated.
- At 12/12/12 with the qualifying evidence above, offer the next suitable available increment and lower initial rep targets, e.g. 10/8/8.

This is an illustration, not a promise of progress every workout. If a member comfortably exceeds the suggested target, record the true reps. Avoid treating a 12/10/8 target met as evidence of decline compared with an earlier different prescription. Evaluate against the intended targets and comparable load.

A true drop set reduces resistance with little recovery; a heavy-to-light set sequence with normal rests is another approach. Neither is the same as fixed-resistance descending reps. Do not automatically prescribe either advanced technique; reserve for an optional, explicitly chosen compatible protocol if supported later.

For bodyweight or timed movements, use relevant reps, duration or approved difficulty variation. Do not invent a kilogram recommendation. Do not freely alter technique or equipment as a progression mechanism.

## 6. Review and member experience

Routine review and session adaptation are separate:
- Each new workout: use latest recommendations for untouched planned sets.
- Weekly review: assess adherence, volume, exercise trends, member feedback and safety; recommend programme changes only when justified. Preserve stable successful routines and explicit approval/versioning.
- Repeated performance decline across muscles may justify recovery review or a temporarily lighter week. Do not impose mandatory calendar deloads for everyone.

Keep the workout card compact. Show a short, actionable message with neutral (maintain), green (progress), amber (adjustment), or red (safety/hold). Hide nonessential text. Expand on demand; show previous versus suggested weight and actual target per set. Acceptance is optional. Use motivational variants consistently during the session, not repeated alerts.

Show genuine personal records and comparable working resistance or rep progress with concise charts. Label resistance change accurately, not as measured muscle growth/strength. Celebrate once, respect reduced motion. Keep detailed history in Progress.

## 7. Engineering and compatibility

- No fresh account should be necessary. Existing logs are the evidence base. Audit legacy defaults, unit conventions, pinned revisions and restrictions. Backfill compatible metadata only when supported by recorded evidence; label unknowns. Never rewrite historical sets or pretend unknowns are valid.
- Use one shared deterministic rule implementation online and offline; cache compatible history with freshness information. Never replace pending local mutations with older snapshots.
- Preserve immutable programme versions; adaptive suggestions must not themselves publish a new version. Explicit future programme edits refresh the active version without changing historical session records.
- Never overwrite completed or manually edited set inputs. Provide a clear explanation if an unchanged prescription is used rather than recent recorded performance.
- Validate plan capacity, availability, unique exercise positions and valid catalogue slugs. External reviewers must use the current supplied import schema (patch or full programme draft as applicable); do not invent schema fields. For per-set targets, map to the actual supported model; if unsupported, report the gap rather than emit invalid JSON.
- Do not silently reinterpret notes as medical restrictions with keyword matching. Respect structured user holds; make the optional notes available to the authorised reviewer.

## 8. Required acceptance tests

1. Three recent suitable completed sets at 18 kg × 12 override an old 16 kg prescription for a new workout, unless an explicit reason makes that unsuitable. A progression hold alone must not cause unexplained reversion.
2. An empty later session cannot erase the last valid performance.
3. Different training days/programme versions, same compatible exercise, share history; incompatible revisions or units never share an unsupported load.
4. 12/10/8 prescribed and achieved with Easy / Moderate / Hard is not automatic regression; no automatic load increase from this single exposure.
5. Two qualifying complete comparable exposures at upper targets can yield a confirmed next increment; unknown increment or missing effort does not.
6. A heavier manually entered set is recorded accurately; suggestion acceptance alone cannot establish a performance record.
7. Relevant safety hold prevents increases; independent movements are not blanket-blocked. User edits and completed sets persist.
8. Mixed weights, unilateral, machine level, added resistance, bodyweight and timed exercises respect their logging conventions.
9. Existing account and new account with equivalent valid histories yield the same result. Offline and online equivalent snapshots yield the same decision.
10. Consecutive programme replacements preserve history and refresh active version. A failed operation does not silently appear successful.

## 9. Adoption and open decisions

This document is a proposal for approval, not proof of implemented behaviour. Store the approved version in the repository (suggested docs/training-methodology.md), reference it in developer instructions and the external coaching prompt, then compare actual code against it. Publish changes to thresholds with rationale and regression tests.

Defaults needing product approval: two fully qualifying exposures within a three-exposure window for increasing load; initial rep ranges and volume guidance; optional descending targets; rest adjustments. No source establishes these exact rules as universally optimal. Recovery scheduling and advanced techniques remain optional future work rather than new v1 requirements.

## References

Scientific evidence (numbered above):
1. ACSM, 2026 position stand: https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/
2. Plotkin et al., 2022, PeerJ, load versus repetition progression: https://doi.org/10.7717/peerj.14142
3. Ramos-Campo et al., 2024, split versus full-body systematic review: https://pubmed.ncbi.nlm.nih.gov/38595233/
4. Drop sets systematic review and meta-analysis, 2023: https://pubmed.ncbi.nlm.nih.gov/37523092/
5. Singer et al., 2024, rest intervals and hypertrophy: https://pubmed.ncbi.nlm.nih.gov/39205815/

Public product references (inspiration only; accessed 25 December 2026):
6. Gravl, recommended weights: https://gravl.ai/help/gravl-science-understand-your-recommended-weights
7. Gravl, exercise selection: https://gravl.ai/help/level-4-exercise-selection
8. Gravl, progression: https://gravl.ai/help/level-3-progression
9. Gravl, fitness plan settings: https://gravl.ai/help/gravl-essentials-set-up-your-fitness-plan
