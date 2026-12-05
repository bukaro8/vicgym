# Fitify catalogue collection report

Generated: 2026-12-04 22:39 UTC

## Inventory
- Exercise entries in Fitify embedded index: 1523
- Eligible after equipment exclusions: 391
- Requires review (ambiguous Gym & Other bench/plate equipment): 5
- Known excluded by equipment/activity category or detail check: 1127
- Complete index entries by Fitify equipment category:
  - barbell: 34
  - bodyweight: 268
  - bosu: 67
  - chair: 217
  - dumbbell: 104
  - foamroller: 58
  - gym_and_other: 339
  - kettlebell: 61
  - medicineball: 61
  - pullupbar: 5
  - resistanceband: 31
  - swissball: 53
  - trx: 98
  - yoga: 127
- Category counts:
  - Barbell: 33
  - Bodyweight: 255
  - Dumbbell: 103

## VicGym mapping
- Existing Exercise Match: 8
- New Exercise: 115
- Possible Duplicate: 58
- Requires Review: 215
- Existing VicGym records are read from checked-in catalogue seed sources only; no database connection is used.
- Fitify publishes muscle_intensity values in its embedded index; highest value(s) map to primary and lower values map to secondary.

## Videos
- Demonstration video URLs: 391
- Files downloaded: 391
- Estimated/downloaded size: Downloaded/known size total: 48.2 MiB (50506932 bytes). Missing sizes are excluded.
- Inventory mode intentionally does not download video files. Re-run with --download-videos only after approving this inventory.

## Missing information among eligible exercises
- equipment: 255
- instructions: 6
- muscles: 55
- technique guidance: 6

## Outstanding review
- Review muscles not represented by VicGym's existing muscle catalogue.
- Gym & Other exercises mentioning a bench or plates remain review items because the indexed equipment tool is ambiguous.
- Validate default reps/rest recommendations and VicGym equipment mappings before any import.
- Size estimates use remote HEAD Content-Length only; URLs without a response are counted as unknown.
