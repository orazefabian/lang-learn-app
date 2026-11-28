import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import { cards, clozeItems, lexemes, phrases, wordForms } from "@/db/schema";
import { normalizeSlovene } from "@/lib/seed/schemas";
import { wordsOf } from "./choices";

/**
 * Where wrong options come from. A good distractor is something she has met:
 * picking "Dober večer" over "Dober dan" is a real decision, picking it over a
 * word she has never seen is not. So the pools start with her own deck and
 * only reach into the wider corpus when the deck is still too small.
 */

const POOL_LIMIT = 40;

export type ItemSide = "slovene" | "german";

type ItemRef = {
  userId: string;
  phraseId?: string | null;
  lexemeId?: string | null;
  /** The lesson that introduced the card; its siblings make the best distractors. */
  lessonId?: string | null;
};

/**
 * Distractor tiers for a phrase or word card: the same lesson first, then the
 * rest of her deck, then active content she has not met. Phrases are offered
 * against phrases and words against words, so the length of an option does
 * not give the answer away.
 */
export async function itemDistractorTiers(
  db: Db,
  item: ItemRef,
  side: ItemSide,
): Promise<string[][]> {
  if (item.phraseId) {
    const own = await db
      .selectDistinct({
        id: phrases.id,
        slovene: phrases.slovene,
        german: phrases.german,
        lessonId: cards.introducedByLessonId,
      })
      .from(cards)
      .innerJoin(phrases, eq(phrases.id, cards.phraseId))
      .where(and(eq(cards.userId, item.userId), ne(phrases.id, item.phraseId)))
      .limit(POOL_LIMIT * 4);

    const pick = (row: { slovene: string; german: string }) =>
      side === "slovene" ? row.slovene : row.german;
    const sameLesson = item.lessonId ? own.filter((row) => row.lessonId === item.lessonId) : [];
    const tiers = [sameLesson.map(pick), own.filter((row) => !sameLesson.includes(row)).map(pick)];

    if (own.length < 3) {
      const wider = await db
        .select({ slovene: phrases.slovene, german: phrases.german })
        .from(phrases)
        .where(and(eq(phrases.status, "active"), ne(phrases.id, item.phraseId)))
        .orderBy(asc(phrases.createdAt))
        .limit(POOL_LIMIT);
      tiers.push(wider.map(pick));
    }
    return tiers;
  }

  if (item.lexemeId) {
    const own = await db
      .selectDistinct({
        id: lexemes.id,
        slovene: lexemes.slovene,
        german: lexemes.german,
        lessonId: cards.introducedByLessonId,
      })
      .from(cards)
      .innerJoin(lexemes, eq(lexemes.id, cards.lexemeId))
      .where(and(eq(cards.userId, item.userId), ne(lexemes.id, item.lexemeId)))
      .limit(POOL_LIMIT * 3);

    const glossed = own.filter((row) => row.german.length);
    const pick = (row: { slovene: string; german: string[] }) =>
      side === "slovene" ? row.slovene : row.german.join(", ");
    const sameLesson = item.lessonId ? glossed.filter((row) => row.lessonId === item.lessonId) : [];
    const tiers = [sameLesson.map(pick), glossed.filter((row) => !sameLesson.includes(row)).map(pick)];

    if (glossed.length < 3) {
      // Frequency order, so the fallback is words she is likely to meet soon.
      const wider = await db
        .select({ slovene: lexemes.slovene, german: lexemes.german })
        .from(lexemes)
        .where(and(eq(lexemes.status, "active"), ne(lexemes.id, item.lexemeId)))
        .orderBy(asc(lexemes.frequencyRank))
        .limit(POOL_LIMIT);
      tiers.push(wider.filter((row) => row.german.length).map(pick));
    }
    return tiers;
  }

  return [];
}

type ClozeRef = {
  answer: string;
  answerNormalized: string;
  wordFormId: string | null;
};

/** Upper-cases the first letter when the answer starts the sentence. */
function matchCase(answer: string, form: string): string {
  const first = answer.charAt(0);
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return form.charAt(0).toUpperCase() + form.slice(1);
  }
  return form;
}

/**
 * Distractors for a missing word: other forms of the same word first.
 *
 * This is where the blank earns its place. Choosing *vidiva* over *vidimo* and
 * *vidim* is exactly the decision the dual asks for; choosing it over *kava*
 * is not. Forms sharing the answer's case or verb form come first, so the
 * options differ in number or person — the thing the blank is about — before
 * they differ in everything. Other single words, then words from the
 * surrounding phrases, fill up when the corpus has no paradigm for the word.
 */
export async function clozeDistractorTiers(
  db: Db,
  cloze: ClozeRef,
  otherPhrases: string[],
  otherWords: string[] = [],
): Promise<string[][]> {
  const lookup = {
    lexemeId: wordForms.lexemeId,
    grammaticalCase: wordForms.grammaticalCase,
    verbForm: wordForms.verbForm,
  };
  const [form] = cloze.wordFormId
    ? await db.select(lookup).from(wordForms).where(eq(wordForms.id, cloze.wordFormId)).limit(1)
    : await db
        .select(lookup)
        .from(wordForms)
        .innerJoin(lexemes, eq(lexemes.id, wordForms.lexemeId))
        .where(eq(wordForms.formNormalized, cloze.answerNormalized || normalizeSlovene(cloze.answer)))
        .orderBy(asc(lexemes.frequencyRank))
        .limit(1);

  const tiers: string[][] = [];

  if (form) {
    const siblings = await db
      .select({
        form: wordForms.form,
        grammaticalCase: wordForms.grammaticalCase,
        verbForm: wordForms.verbForm,
      })
      .from(wordForms)
      .where(eq(wordForms.lexemeId, form.lexemeId));

    const close = siblings.filter(
      (row) =>
        (form.grammaticalCase !== null && row.grammaticalCase === form.grammaticalCase) ||
        (form.verbForm !== null && row.verbForm === form.verbForm),
    );
    tiers.push(close.map((row) => matchCase(cloze.answer, row.form)));
    tiers.push(
      siblings.filter((row) => !close.includes(row)).map((row) => matchCase(cloze.answer, row.form)),
    );
  }

  tiers.push(otherWords, otherPhrases.flatMap(wordsOf));
  return tiers;
}

/** Other cloze answers in her deck: plausible single Slovene words. */
export async function ownClozeAnswers(db: Db, userId: string, excludeId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ answer: clozeItems.answer })
    .from(cards)
    .innerJoin(clozeItems, eq(clozeItems.id, cards.clozeItemId))
    .where(and(eq(cards.userId, userId), isNotNull(cards.clozeItemId), ne(clozeItems.id, excludeId)))
    .limit(POOL_LIMIT);
  return rows.map((row) => row.answer);
}

/** Slovene of the phrases she has, for the word-level fallback pool. */
export async function ownPhraseTexts(db: Db, userId: string, excludeIds: string[]): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: phrases.id, slovene: phrases.slovene })
    .from(cards)
    .innerJoin(phrases, eq(phrases.id, cards.phraseId))
    .where(eq(cards.userId, userId))
    .limit(POOL_LIMIT);
  const excluded = new Set(excludeIds);
  return rows.filter((row) => !excluded.has(row.id)).map((row) => row.slovene);
}
