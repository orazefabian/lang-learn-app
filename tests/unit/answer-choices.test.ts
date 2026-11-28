import { describe, expect, it } from "vitest";
import {
  buildChoices,
  CHOICE_COUNT,
  gradeChoice,
  offersChoices,
  seededShuffle,
  wordsOf,
} from "@/lib/answers/choices";
import { withLessonChoices } from "@/lib/lessons/service";

describe("seededShuffle", () => {
  it("gives the same order for the same seed, so options never move on resume", () => {
    const items = ["a", "b", "c", "d", "e", "f"];
    expect(seededShuffle(items, "card-1")).toEqual(seededShuffle(items, "card-1"));
    expect([...seededShuffle(items, "card-1")].sort()).toEqual(items);
  });

  it("does not leave every list in its original order", () => {
    const items = ["a", "b", "c", "d", "e", "f"];
    const seeds = ["x", "y", "z", "w"];
    expect(seeds.some((seed) => seededShuffle(items, seed).join() !== items.join())).toBe(true);
  });
});

describe("buildChoices", () => {
  it("puts the answer among three distractors", () => {
    const choices = buildChoices({
      answer: "Dober dan!",
      tiers: [["Dobro jutro!", "Dober večer!", "Lahko noč!", "Adijo!"]],
      seed: "s",
    });
    expect(choices).toHaveLength(CHOICE_COUNT);
    expect(choices).toContain("Dober dan!");
  });

  it("draws from earlier tiers first", () => {
    const choices = buildChoices({
      answer: "vidiva",
      tiers: [["vidimo", "vidim", "vidita"], ["kava", "hiša"]],
      seed: "s",
    });
    expect([...(choices ?? [])].sort()).toEqual(["vidim", "vidimo", "vidita", "vidiva"]);
  });

  it("falls through to later tiers when the first runs short", () => {
    const choices = buildChoices({ answer: "vidiva", tiers: [["vidimo"], ["kava", "hiša"]], seed: "s" });
    expect([...(choices ?? [])].sort()).toEqual(["hiša", "kava", "vidimo", "vidiva"]);
  });

  it("never offers a second right answer as a distractor", () => {
    const choices = buildChoices({
      answer: "die Mutter, die Mama",
      acceptable: ["die Mutter", "die Mama"],
      tiers: [["die Mama", "der Vater", "die Schwester", "der Bruder"]],
      seed: "s",
    });
    expect(choices).not.toContain("die Mama");
    expect(choices).toHaveLength(CHOICE_COUNT);
  });

  it("drops options that differ from the answer or each other only by carons or punctuation", () => {
    const choices = buildChoices({
      answer: "čas",
      tiers: [["cas", "Čas!", "mama", "mama.", "oče"]],
      seed: "s",
    });
    // One of each: the answer once, "mama" once (in whichever spelling), "oče".
    expect(choices).toHaveLength(3);
    expect(choices).toContain("čas");
    expect(choices).toContain("oče");
  });

  it("returns null when there is nothing to set beside the answer", () => {
    expect(buildChoices({ answer: "Živjo!", tiers: [[], ["Živjo!"]], seed: "s" })).toBeNull();
  });
});

describe("gradeChoice", () => {
  it("counts the exact option as right", () => {
    expect(gradeChoice("Dober dan!", ["Dober dan!"]).verdict).toBe("correct");
  });

  it("gives a near miss no typo budget — on screen it is a different option", () => {
    // Typed, "vidimo" for "vidiva" is far off anyway; "Dober dan" for "Dobri dan"
    // would be "almost". Picked, both are simply another option.
    expect(gradeChoice("Dobri dan", ["Dober dan"]).verdict).toBe("wrong");
  });

  it("accepts any acceptable gloss", () => {
    expect(gradeChoice("die Mama", ["die Mutter, die Mama", "die Mutter", "die Mama"]).verdict).toBe(
      "correct",
    );
  });
});

describe("offersChoices", () => {
  it("offers choices while a card is new or still in its learning steps", () => {
    for (const type of ["recognition", "production", "listening", "cloze"]) {
      expect(offersChoices(type, "new")).toBe(true);
      expect(offersChoices(type, "learning")).toBe(true);
    }
  });

  it("asks her to type once FSRS has graduated the card", () => {
    expect(offersChoices("production", "review")).toBe(false);
    expect(offersChoices("cloze", "review")).toBe(false);
  });

  it("brings choices back after a lapse", () => {
    expect(offersChoices("production", "relearning")).toBe(true);
  });

  it("never turns speaking or dictation into a pick", () => {
    expect(offersChoices("speaking", "new")).toBe(false);
    expect(offersChoices("dictation", "new")).toBe(false);
  });
});

describe("wordsOf", () => {
  it("splits a phrase into words without their punctuation", () => {
    expect(wordsOf("Se vidiva!")).toEqual(["Se", "vidiva"]);
    expect(wordsOf("„Kako si?“")).toEqual(["Kako", "si"]);
  });
});

describe("withLessonChoices", () => {
  const item = (id: string, slovene: string, kind: "phrase" | "lexeme" = "phrase") => ({
    id,
    kind,
    slovene,
    choices: null as string[] | null,
  });

  it("builds each item's options from its lesson siblings", () => {
    const items = withLessonChoices([
      item("1", "Živjo!"),
      item("2", "Dober dan!"),
      item("3", "Dobro jutro!"),
      item("4", "Dober večer!"),
      item("5", "Lahko noč!"),
    ]);
    for (const entry of items) {
      expect(entry.choices).toHaveLength(CHOICE_COUNT);
      expect(entry.choices).toContain(entry.slovene);
    }
  });

  it("prefers phrases she has already been shown in this lesson", () => {
    const items = withLessonChoices([
      item("1", "Živjo!"),
      item("2", "Dober dan!"),
      item("3", "Dobro jutro!"),
      item("4", "Dober večer!"),
      item("5", "Lahko noč!"),
      item("6", "Adijo!"),
    ]);
    // The fourth item has exactly three predecessors, so they are its options.
    expect([...(items[3]?.choices ?? [])].sort()).toEqual(
      ["Dober dan!", "Dober večer!", "Dobro jutro!", "Živjo!"].sort(),
    );
  });

  it("offers phrases against phrases before reaching for single words", () => {
    const items = withLessonChoices([
      item("1", "Kako si?"),
      item("2", "Dobro sem."),
      item("3", "mama", "lexeme"),
      item("4", "Hvala."),
      item("5", "Prosim."),
    ]);
    expect(items[0]?.choices).not.toContain("mama");
  });

  it("leaves a lesson of one item without choices", () => {
    expect(withLessonChoices([item("1", "Živjo!")])[0]?.choices).toBeNull();
  });
});
