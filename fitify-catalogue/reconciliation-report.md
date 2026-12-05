# Final Fitify catalogue reconciliation

## Production baseline

Read-only repeatable-read export: **2026-12-04T23:39:30.829165+00:00** from https://gym.vicstack.uk. Exported 50 exercises, 21 muscles and 20 equipment records with real IDs, current revision IDs, full measurement conventions, required-equipment joins and current media. No seed definitions are read by this reconciliation.

Source SHA-256: `0fbd615689347b26ff9acbe87a785f842809d3a70a64b41d2841f894e2a6e594`
Production export SHA-256: `fe625a1978679bbf852edd8eaa8986b7d1de36a35bfee3ecb765c13da5639182`

## Final results

All **411 source records** are accounted for, including the **391 originally eligible downloaded exercises**, original exclusions and Gym & Other review entries.

| Classification | All collected | Originally eligible |
| --- | ---: | ---: |
| Existing exercise update | 27 | 27 |
| New exercise ready for import | 311 | 311 |
| Requires manual review | 19 | 12 |
| Excluded | 54 | 41 |

| Source category | Existing update | New ready | Manual review | Excluded |
| --- | ---: | ---: | ---: | ---: |
| barbell | 2 | 30 | 2 | 0 |
| bodyweight | 3 | 206 | 12 | 47 |
| dumbbell | 22 | 75 | 5 | 2 |
| gym_and_other | 0 | 0 | 0 | 5 |

## Decisions and preserved contracts

- Current production identities, defaults and exact measurement fields win over new recommendations. Matched proposals carry expectedCurrentRevisionId for optimistic concurrency; all current media are retained. No identity, programme or history changes are made.
- Barbell Shoulder Press is seated in the sampled demonstration and requires a bench; it cannot match Machine Shoulder Press or a standing dumbbell press. Bodyweight Calf Raises cannot match the weighted Calf Raises identity. Seated concentration curls cannot silently replace the standing concentration curl.
- Fuzzy names only provide compatible suggestions. Known routine synonyms resolve with equipment-compatible curated aliases. Different grip, posture, implement and measurement variations remain distinct without sending every related squat/curl/plank to manual review.
- The current Plank identity is REPETITIONS. Its timed Fitify equivalent receives a new duration slug and a relatedExistingExercise reference; it never changes the old identity into seconds. Do not infer seconds from the legacy target of 12 reps.
- Trapezius, hip abductors and serratus anterior resolve to actual production Muscle IDs. Movement rules assign one prime mover and a restrained list of synergists. All Fitify intensities remain supporting evidence; activation-only/stabiliser muscles are not automatically counted as secondary.
- Routine exercise steps are specialised for grip, posture, support, unilateral execution and combination cycles. Curated technique avoids blindly endorsing generic source speed/position cues; original technique/breathing tips remain separately preserved. Sampled setup frames were reviewed for every downloaded association, with selected multi-position checks; this is not a claim of full-clip biomechanical or clinical verification.
- Required equipment resolves actual DB IDs. The adjustable bench uses existing slug incline-bench and retains its legacy STEP metadata. Unavailable barbell/plate/rack/platform rows are an explicit activation gate, not an ambiguous definition. A ready proposal does not automatically enable equipment or active publication.
- Bare-bar demonstrations list plates as optional unless present in the sampled setup; loaded barbell demonstrations require plates. Rack/safeties are required for rack-dependent lifts. Walls are documented as environmental support, not silently invented Equipment rows.
- Source demonstrations containing chairs are excluded even if a bench version could be performed. No video is reassigned to a substitute exercise. Yoga and neck movements and all previously prohibited equipment remain outside scope. Original exclusions without corroborating retained evidence remain review items if their media is missing, rather than being blindly re-excluded.
- Duration uses integer seconds and separate timed sets per side. Carries and conditioning can use time without requiring unsupported distance fields. New duration proposals retain defaultTargetReps=12 solely because the deployed schema keeps that legacy required column; userFacingTargetReps is null and defaultDurationSeconds is authoritative.
- Repetition recommendations use 45–90 second rest. New per-dumbbell simultaneous work uses multiplier 2; two-dumbbell lunges logged per side use 4; alternating single-arm lifts logged per side use 2. TOTAL_LOAD is the complete external implement load. Existing multipliers/rep modes are preserved even where a physical-volume recommendation differs. Duration does not contribute kg-rep volume.
- Remaining taxonomy proposal: Scarecrow demonstrates external shoulder rotation. A rotator-cuff primary classification is not in the deployed catalogue; that record remains manual review. No further schema changes are needed for ready records.

## Readiness and media validation

- Ready existing/new proposals: 338; timed proposals among them: 84.
- Ready proposals requiring equipment availability confirmation before active publication: 35.
- Downloaded associations with validated local checksum/size and source URLs: 391.
- The two same-name Single Leg Plank source identifiers use exactly the same source URL and local asset. Missing duplicate metadata is filled only from that canonical same-URL/same-path record; original metadata is retained separately. The duplicate is excluded from import, with a canonical Fitify ID. Other semantic duplicates require an explicit decision rather than arbitrary media replacement.
- Every row retains Fitify ID, source page, source video URL, thumbnail URL, original video filename/path and checksum. Proposed new slugs do not rename any media. Existing current media and staged Fitify media are separate.

## Outstanding manual decisions

- `bo216_table_pose` — **Table Pose**: Unresolved movement: source name and setup do not establish a safe, distinct definition; Table Pose may be a reverse-table strength variation or yoga; confirm scope before exclusion/import.
- `bo225_hindu_pushups` — **Hindu Push-Ups**: Hindu push-up has a flowing shoulder/spinal movement; confirm complete sequence and whether it belongs outside the yoga exclusion.
- `bo099_rollouts` — **Roll-Outs**: Unresolved movement: source name and setup do not establish a safe, distinct definition; Floor roll-over is not an ab-wheel rollout. Needs specialised spinal range and exercise naming review.
- `db062_mason_twist` — **Mason Twist**: Mason twist may duplicate the same-equipment Russian twist. Confirm whether a distinct variation is intended.
- `db222_close_grip_dumbbell_press` — **Close Grip Press**: Close Grip Press and Hex Press have similar palms-in bench setups; confirm whether a distinct grip/squeeze variation warrants both identities.
- `bo001_side_leg_lift` — **Side Leg Lift**: Seated lateral leg sweep differs from side-lying hip abduction; confirm the exact hip path before assigning prime mover.
- `bo033_hurdler_stretch` — **Hurdler Stretch**: No collected local MP4
- `bo053_mason_twist` — **Mason Twist**: Mason twist may duplicate bodyweight Russian twist. Confirm whether a distinct variation is intended.
- `bo150_quadricep_stretch` — **Quadricep Stretch**: No collected local MP4
- `bo176_hamstring_kickback` — **Hamstring Kickback**: No collected local MP4
- `db034_shoulder_shrug` — **Shoulder Shrug**: No collected local MP4
- `db207_dumbbell_scarecrow` — **Scarecrow**: Sampled sequence confirms external shoulder rotation, whose prime movers need a rotator-cuff classification or an explicit coach-approved taxonomy decision; do not relabel it as an ordinary anterior-deltoid raise.; Missing production muscle identities: rotator-cuff
- `bb004_behind_the_neck_press` — **Behind the Neck Press**: No collected local MP4
- `bo151_hip_flexor_stretch` — **Hip Flexor Stretch**: No collected local MP4
- `bo303_seal_pushups` — **Seal Push-Ups**: Seal push-up has a marked spinal extension component; confirm intended sequence and scope.
- `db237_dumbbell_reverse_crunch` — **Reverse Crunch**: Dumbbells are held statically overhead while the pelvis moves. Confirm the intended recorded load/volume convention instead of silently converting to pure bodyweight.
- `bo158_deep_squat_stretch` — **Deep Squat Stretch**: No collected local MP4
- `bb214_jefferson_curl_with_barbell` — **Jefferson Curl**: Jefferson curl uses loaded spinal flexion and an elevated platform; coach must approve intended range and suitability.
- `bo322_bicep_curls` — **Bicep Curls**: Bodyweight biceps curl uses an elevated hand support and substantial trunk lean; verify support, loading mechanism and instructions.

## Excluded records

- `bo050_plow_pose` — Plow Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo094_front_neck_resistance` — Front Neck Resistance: Neck exercise outside requested scope
- `bo119_warrior_2` — Warrior II: Yoga-labelled pose or yoga movement outside requested scope
- `bo198_step_ups` — Step-Ups: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `db014_single_leg_deadlift` — Single Leg Deadlift: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo092_side_neck_resistance` — Side Neck Resistance: Neck exercise outside requested scope
- `bo093_neck_looking_around` — Neck Looking Around: Neck exercise outside requested scope
- `bo106_crow_pose` — Crow Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo116_triangle_pose` — Triangle Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo149_roof_pose` — Roof Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo181_warrior_3` — Warrior III: Yoga-labelled pose or yoga movement outside requested scope
- `bo321_single_leg_plank` — Single Leg Plank: Exact same-equipment/source video duplicate; canonical source bo206_one_leg_plank
- `bo049_shoulder_stand` — Shoulder Stand: Yoga-labelled pose or yoga movement outside requested scope
- `bo103_chair_pose` — Chair Pose: Prohibited equipment/activity: chair; Yoga-labelled pose or yoga movement outside requested scope
- `bo104_low_cobra` — Low Cobra: Yoga-labelled pose or yoga movement outside requested scope
- `bo113_yoga_backbend` — Yoga Backbend: Prohibited equipment/activity: yoga
- `bo115_side_angle_extension` — Side Angle Extension: Yoga-labelled pose or yoga movement outside requested scope
- `bo118_half_triangle` — Half Triangle: Yoga-labelled pose or yoga movement outside requested scope
- `bo140_threading_the_needle` — Threading the Needle: Yoga-labelled pose or yoga movement outside requested scope
- `bo196_bulgarian_squat` — Bulgarian Squat: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo324_decline_pushups` — Decline Push-Ups: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo365_one_leg_chair_squat` — One Leg Chair Squats: Prohibited equipment/activity: chair; Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo051_pigeon_pose` — Lazy Pigeon: Yoga-labelled pose or yoga movement outside requested scope
- `bo089_side_neck_stretch` — Side Neck Stretch: Neck exercise outside requested scope
- `bo090_back_neck_stretch` — Back Neck Stretch: Neck exercise outside requested scope
- `bo097_armpit_check_stretch` — Armpit Check Stretch: Armpit Check Stretch is a neck stretch in the source setup.
- `bo101_chair_pose_twist` — Chair Pose Twist: Prohibited equipment/activity: chair; Yoga-labelled pose or yoga movement outside requested scope
- `bo105_swan_pose` — Swan Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo108_forward_fold` — Forward Fold: Yoga-labelled pose or yoga movement outside requested scope
- `bo109_deep_breathing` — Deep Breathing: Breathing-only yoga-style drill outside the requested resistance/bodyweight exercise scope.
- `bo156_bent_over_twist` — Bent Over Twist: Prohibited equipment/activity: yoga
- `bo199_tricep_dips` — Tricep Dips: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo327_bench_butt_kicks` — Butt Kicks: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo328_two_way_butt_kicks` — Two Way Butt Kicks: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `gm656_smith_bench_press` — Smith Bench Press: Prohibited equipment/activity: smith; Smith/cable or unsupported source equipment category
- `gm659_smith_close_grip_bench_press` — Smith Close Grip Bench Press: Prohibited equipment/activity: smith; Smith/cable or unsupported source equipment category
- `gm661_smith_decline_bench_press` — Smith Decline Bench Press: Prohibited equipment/activity: smith; Smith/cable or unsupported source equipment category
- `gm664_smith_incline_bench_press` — Smith Incline Bench Press: Prohibited equipment/activity: smith; Smith/cable or unsupported source equipment category
- `db059_one_calf_raises` — One Calf Raises: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo110_mountain_pose` — Mountain Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo114_namaste_breathing` — Namaste Breathing: Yoga-labelled pose or yoga movement outside requested scope
- `bo163_elbow_cat_cow_pose` — Elbow Cat-Cow Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo164_cat_cow_pose` — Cat-Cow Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo170_half_shoulder_stand` — Half Shoulder Stand: Yoga-labelled pose or yoga movement outside requested scope
- `bo172_bridge_pose` — Bridge Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo325_upside_down_pushup` — Upside Down Push-Ups: Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo360_chair_squats` — Chair Squats: Prohibited equipment/activity: chair; Chair visible in sampled source video; do not replace its association with an approved bench variation
- `bo361_wide_chair_squat` — Sumo Chair Squats: Prohibited equipment/activity: chair; Chair visible in sampled source video; do not replace its association with an approved bench variation
- `gm509_cable_kneeling_triceps_extension` — Cable Kneeling Bench Overhead Triceps Extension: Prohibited equipment/activity: cable; Smith/cable or unsupported source equipment category
- `bo091_front_neck_stretch` — Front Neck Stretch: Neck exercise outside requested scope
- `bo107_fish_pose` — Fish Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo160_child_pose` — Child Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo168_reclined_cobblers_pose` — Reclined Cobbler's Pose: Yoga-labelled pose or yoga movement outside requested scope
- `bo175_pigeon_king` — Pigeon Pose: Yoga-labelled pose or yoga movement outside requested scope

## Reproduce and import boundary

`python3 fitify-catalogue/scripts/reconcile_fitify.py` reads the saved production-catalogue.json and original exercises.json and regenerates only reconciliation outputs. `--vicgym-catalogue-json` may select another complete export with the same schema. A new production export is needed if administrators edit catalogue data before bulk import.
The export came from an explicitly read-only database transaction. The reconciliation command is offline and has no database connection, writes, Cloudinary uploads, media downloads or seed dependency. The future importer must recheck IDs/current revision IDs, preserve existing load/count/measurement semantics, and stage media replacements for review. No Fitify exercises have been imported.

## Validation

The companion validate_reconciliation.py verifies full record accounting, real production muscle/equipment IDs, classification gates, duplicate/collision safety, preserved matched conventions, duration semantics, source media associations, local video checksums and original-file hashes. Run it after regenerating the files.
