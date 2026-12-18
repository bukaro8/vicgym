import type { ProgressionCategory } from "./progression";

const messages: Record<ProgressionCategory, readonly string[]> = {
  weight: [
    "Your consistency earned the next available step.",
    "You’ve built a solid base at this weight.",
    "Three strong sessions make a good case for a small step.",
    "The work you’ve logged is paying off.",
    "You’ve cleared the target. A small increase is on the table.",
  ],
  reps: [
    "Same weight, one more good repetition.",
    "A little more work at a familiar weight can go a long way.",
    "You’ve got a steady base to build on.",
    "One controlled repetition is a step forward.",
    "Your consistency is creating room for another rep.",
  ],
  maintain: [
    "Progress isn’t always about lifting heavier.",
    "A repeatable session is worth building on.",
    "Same weight, better control. Every repetition counts.",
    "A steady day still moves the plan forward.",
    "Keep the focus on the work you can repeat.",
  ],
  rest: [
    "Give yourself time to make the next set count.",
    "A little more breathing room can help.",
    "The pause is part of the work.",
    "Take the time you need between sets.",
    "Let the next set start on your terms.",
  ],
  reduce: [
    "A lighter setting can give you room to reset.",
    "Adjusting the load is part of training well.",
    "Give yourself room to regain control of each rep.",
    "You can take the easier option today.",
    "A manageable set is a good place to rebuild.",
  ],
  insufficient: [
    "Keep a record and the picture will get clearer.",
    "The first few workouts give us a baseline.",
    "Every logged set helps us see your pattern.",
    "Take the time to learn what feels repeatable.",
    "Your training log is a good place to start.",
  ],
};

export function progressionMessage(
  category: ProgressionCategory,
  workoutExerciseKey: string,
) {
  const choices = messages[category];
  const hash = Array.from(workoutExerciseKey).reduce(
    (n, character) => (n * 31 + character.charCodeAt(0)) >>> 0,
    0,
  );
  return choices[hash % choices.length];
}
