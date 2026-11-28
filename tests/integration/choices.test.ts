import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestDatabase, type TestDatabase } from "./helpers/database";

/**
 * Picking before typing (issue 51), against a real database.
 *
 * The rules worth pinning down: a lesson never asks her to type, its options
 * come from the lesson itself, a missing word is offered against the other
 * forms of the same word, and a review card stops offering choices exactly
 * when FSRS graduates it — and offers them again after a lapse.
 */
let database: TestDatabase;
let db: typeof import("@/db/client").db;
let schema: typeof import("@/db/schema");
let lessonsService: typeof import("@/lib/lessons/service");
let session: typeof import("@/lib/session/service");
let drizzle: typeof import("drizzle-orm");

let userId: string;
let lessonId: string;
let phraseIds: string[] = [];

const GREETINGS = [
  ["Živjo!", "Hallo!"],
  ["Dober dan!", "Guten Tag!"],
  ["Dobro jutro!", "Guten Morgen!"],
  ["Dober večer!", "Guten Abend!"],
  ["Se vidiva!", "Wir sehen uns!"],
] as const;

beforeAll(async () => {
  database = await startTestDatabase();
  process.env.DATABASE_URL = database.url;
  process.env.SESSION_SECRET = "integration-test-secret-that-is-long-enough";
  process.env.MEDIA_ROOT = await mkdtemp(path.join(tmpdir(), "slo-choices-"));

  db = (await import("@/db/client")).db;
  schema = await import("@/db/schema");
  lessonsService = await import("@/lib/lessons/service");
  session = await import("@/lib/session/service");
  drizzle = await import("drizzle-orm");

  const [user] = await db
    .insert(schema.users)
    .values({ email: "choices@test.local", displayName: "Lernende", role: "learner" })
    .returning({ id: schema.users.id });
  userId = user!.id;
  await db.insert(schema.userSettings).values({ userId });

  const inserted = await db
    .insert(schema.phrases)
    .values(
      GREETINGS.map(([slovene, german]) => ({
        slovene,
        sloveneNormalized: slovene.toLowerCase(),
        german,
        status: "active" as const,
        source: "seed" as const,
      })),
    )
    .returning({ id: schema.phrases.id });
  phraseIds = inserted.map((row) => row.id);

  const [lesson] = await db
    .insert(schema.lessons)
    .values({ slug: "gruessen", titleDe: "Grüßen", position: 1, status: "active" })
    .returning({ id: schema.lessons.id });
  lessonId = lesson!.id;
  await db
    .insert(schema.lessonItems)
    .values(phraseIds.map((phraseId, position) => ({ lessonId, phraseId, position })));

  // A paradigm for videti, so the blank in "Se vidiva!" has real neighbours.
  const [videti] = await db
    .insert(schema.lexemes)
    .values({
      slovene: "videti",
      sloveneNormalized: "videti",
      german: ["sehen"],
      partOfSpeech: "verb",
      status: "active",
      source: "seed",
    })
    .returning({ id: schema.lexemes.id });
  const forms = await db
    .insert(schema.wordForms)
    .values(
      (
        [
          ["vidim", "first", "singular"],
          ["vidiva", "first", "dual"],
          ["vidimo", "first", "plural"],
          ["vidita", "second", "dual"],
        ] as const
      ).map(([form, person, number]) => ({
        lexemeId: videti!.id,
        form,
        formNormalized: form,
        person,
        number,
        verbForm: "present" as const,
      })),
    )
    .returning({ id: schema.wordForms.id, form: schema.wordForms.form });

  await db.insert(schema.clozeItems).values({
    phraseId: phraseIds[4] as string,
    position: 1,
    answer: "vidiva",
    answerNormalized: "vidiva",
    wordFormId: forms.find((row) => row.form === "vidiva")!.id,
    focusNumber: "dual",
    status: "active",
  });
});

afterAll(async () => {
  await database?.stop();
});

describe("the lesson", () => {
  it("gives every item four Slovene options from the lesson, answer included", async () => {
    const lesson = await lessonsService.getLesson(db, userId, "gruessen");
    const lessonSlovene = GREETINGS.map(([slovene]) => slovene);

    for (const item of lesson!.items) {
      expect(item.choices).toHaveLength(4);
      expect(item.choices).toContain(item.slovene);
      for (const option of item.choices ?? []) expect(lessonSlovene).toContain(option);
    }
  });

  it("offers the missing word against the other forms of the same word", async () => {
    const lesson = await lessonsService.getLesson(db, userId, "gruessen");
    const practice = lesson!.items[4]?.practice;
    expect([...(practice?.options ?? [])].sort()).toEqual(["vidim", "vidimo", "vidita", "vidiva"]);
  });

  it("shows the same options every time she opens it", async () => {
    const first = await lessonsService.getLesson(db, userId, "gruessen");
    const second = await lessonsService.getLesson(db, userId, "gruessen");
    expect(second!.items.map((item) => item.choices)).toEqual(
      first!.items.map((item) => item.choices),
    );
  });
});

describe("review cards", () => {
  async function cardFor(exerciseType: string, phraseId?: string) {
    const rows = await db
      .select()
      .from(schema.cards)
      .where(
        drizzle.and(
          drizzle.eq(schema.cards.userId, userId),
          drizzle.eq(schema.cards.exerciseType, exerciseType as "production"),
        ),
      );
    return phraseId ? rows.find((row) => row.phraseId === phraseId)! : rows[0]!;
  }

  beforeAll(async () => {
    await lessonsService.completeLesson(db, userId, lessonId);
  });

  it("asks a new production card as a pick among the lesson's phrases", async () => {
    const card = await cardFor("production", phraseIds[1]);
    const prompt = await session.getCardPrompt(db, card.id);

    expect(prompt?.answer).toBe("Dober dan!");
    expect(prompt?.choices).toHaveLength(4);
    expect(prompt?.choices).toContain("Dober dan!");
    for (const option of prompt?.choices ?? []) {
      expect(GREETINGS.map(([slovene]) => slovene)).toContain(option);
    }
  });

  it("offers German meanings on a recognition card", async () => {
    const card = await cardFor("recognition", phraseIds[1]);
    const prompt = await session.getCardPrompt(db, card.id);
    expect(prompt?.choices).toContain("Guten Tag!");
    for (const option of prompt?.choices ?? []) {
      expect(GREETINGS.map(([, german]) => german)).toContain(option);
    }
  });

  it("offers a cloze card the other forms of the word", async () => {
    const card = await cardFor("cloze");
    const prompt = await session.getCardPrompt(db, card.id);
    expect([...(prompt?.choices ?? [])].sort()).toEqual(["vidim", "vidimo", "vidita", "vidiva"]);
  });

  it("asks her to type once FSRS has graduated the card, and picks again after a lapse", async () => {
    const card = await cardFor("production", phraseIds[2]);

    await db
      .update(schema.cards)
      .set({ state: "review", stability: 2.3 })
      .where(drizzle.eq(schema.cards.id, card.id));
    expect((await session.getCardPrompt(db, card.id))?.choices).toBeNull();

    await db
      .update(schema.cards)
      .set({ state: "relearning", stability: 0.8 })
      .where(drizzle.eq(schema.cards.id, card.id));
    expect((await session.getCardPrompt(db, card.id))?.choices).toContain("Dobro jutro!");
  });
});
