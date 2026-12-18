// BOE-A-2026-9982, bases 6.1.1.d, 7.3 and 7.7. The study target is separate.
export const examRoute = "guardia-civil";
export const scoredCount = 20;
export const passMark = 8;
export const studyTarget = 18;
export const examPath = "/examenes-guardia-civil-pdf";

export function examScore(correct, incorrect) {
  // Compare integer thirds before any display rounding.
  const thirds = Math.max(0, 3 * correct - incorrect);
  return { net: thirds / 3, passed: thirds >= 3 * passMark, target: thirds >= 3 * studyTarget };
}

export function scoreLabel(result, copy) {
  return result.target ? copy.onTarget : result.passed ? copy.passed : copy.below;
}

export function scoredQuestions(questions, annulled = 0) {
  if (
    questions.length !== scoredCount + 1 ||
    !Number.isInteger(annulled) ||
    annulled < 0 ||
    annulled > scoredCount
  )
    throw new RangeError("Revisa la pregunta anulada.");
  return questions.filter((_, i) => i !== (annulled ? annulled - 1 : scoredCount));
}

// These keys refer exclusively to publicly released papers with no annulled items.
export function markSheet(key, answers) {
  if (
    typeof key !== "string" ||
    !/^[ABCD]{21}$/.test(key) ||
    !Array.isArray(answers) ||
    answers.length !== key.length ||
    !answers.every((a) => typeof a === "string" && /^[ABCD]?$/.test(a))
  )
    return null;
  const counted = scoredQuestions(answers);
  const correct = counted.filter((a, i) => a === key[i]).length;
  const blank = counted.filter((a) => !a).length;
  const incorrect = scoredCount - correct - blank;
  return { key, total: scoredCount, correct, incorrect, blank, ...examScore(correct, incorrect) };
}
