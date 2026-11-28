import { compareAgainstAny, foldDiacritics, normalizeAnswer, type AnswerComparison } from "./compare";

/**
 * Multiple choice: the rung between hearing a phrase and typing it.
 *
 * Asking a beginner to type Slovene she met thirty seconds ago is recall
 * before recognition, and it mostly teaches her that she cannot do it yet.
 * Picking the right one out of four asks for what she can already do — tell
 * it apart from its neighbours — and every pick, right or wrong, shows her
 * another phrase with its meaning. Typing comes once the scheduler considers
 * the card learned (see `offersChoices`).
 */

/** Four is enough to make guessing unrewarding and still fits under a thumb. */
export const CHOICE_COUNT = 4;

/** The key two options collide on: same letters, ignoring case, punctuation and carons. */
function choiceKey(value: string): string {
  return foldDiacritics(normalizeAnswer(value));
}

/** FNV-1a: a small, stable string hash, so a seed always gives the same order. */
function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32 — deterministic and plenty random for shuffling four buttons. */
function random(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher–Yates with a seeded generator. Seeded because the same card has to
 * show the same options in the same order when it is rendered again — on
 * resume, or from the offline bundle — or the answer would appear to move.
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const next = random(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

export type BuildChoicesInput = {
  /** The option that is right, exactly as it should be shown. */
  answer: string;
  /**
   * Everything else that also counts. An option equal to one of these would be
   * a second right answer marked wrong, so none is ever used as a distractor.
   */
  acceptable?: string[];
  /**
   * Distractor candidates in order of preference — e.g. other forms of the
   * same word, then the rest of the lesson. A tier is only drawn from once the
   * ones before it are used up.
   */
  tiers: string[][];
  seed: string;
  count?: number;
};

/**
 * The options for one question, answer included, in a stable shuffled order.
 * Returns null when there is nothing to put next to the answer: one button is
 * not a choice, and the caller then skips the step or falls back to typing.
 */
export function buildChoices(input: BuildChoicesInput): string[] | null {
  const count = input.count ?? CHOICE_COUNT;
  const taken = new Set([input.answer, ...(input.acceptable ?? [])].map(choiceKey));
  const distractors: string[] = [];

  for (const [index, tier] of input.tiers.entries()) {
    if (distractors.length >= count - 1) break;
    for (const candidate of seededShuffle(tier, `${input.seed}:${index}`)) {
      if (distractors.length >= count - 1) break;
      const trimmed = candidate.trim();
      const key = choiceKey(trimmed);
      if (!key || taken.has(key)) continue;
      taken.add(key);
      distractors.push(trimmed);
    }
  }

  if (!distractors.length) return null;
  return seededShuffle([input.answer, ...distractors], input.seed);
}

/**
 * Grades a pick. Unlike a typed answer there is no typo budget: the options
 * are on screen, so a near miss is a different option, not a slipped finger.
 */
export function gradeChoice(choice: string, acceptable: string[]): AnswerComparison {
  const comparison = compareAgainstAny(choice, acceptable);
  const exact = acceptable.some((target) => normalizeAnswer(target) === normalizeAnswer(choice));
  return {
    ...comparison,
    verdict: exact ? "correct" : "wrong",
    diacriticsOnly: false,
    acceptedWithTypo: false,
  };
}

/** Exercises that can be asked as a pick. Speaking and dictation cannot. */
const CHOICE_EXERCISES = new Set(["recognition", "production", "listening", "cloze"]);

/**
 * Whether a review card asks her to pick rather than type.
 *
 * Choices last as long as FSRS has not graduated the card — new, and through
 * its learning steps. From the first proper review on she types, because
 * recognising a phrase among four is not the same as being able to say it,
 * and the Satzbuch only counts what she can say: it needs a production card
 * in the review state, which in practice means at least one typed answer
 * (FSRS-6 takes a new card answered "Gut" to 2.3 days in learning, the next
 * "Gut" graduates it, and only the one after that passes a week). A lapse puts
 * the card into relearning and brings the choices back with it: forgetting
 * something earns the easier rung, not a harder test.
 */
export function offersChoices(
  exerciseType: string,
  state: "new" | "learning" | "review" | "relearning",
): boolean {
  return CHOICE_EXERCISES.has(exerciseType) && state !== "review";
}

/** Tokens of a phrase as words, without the punctuation stuck to them. */
export function wordsOf(phrase: string): string[] {
  return phrase
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
}
