"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { AudioPlayer } from "@/components/audio-player";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { gradeChoice } from "@/lib/answers/choices";
import { keyIntent, startPosition } from "@/lib/lessons/player-position";
import type { LessonView } from "@/lib/lessons/service";
import { cn } from "@/lib/utils";
import { beginLesson, finishLesson, saveLessonCursor } from "./actions";

/**
 * The lesson: a short guided sequence, one thing on screen at a time.
 *
 * Presentation first — the item, its audio, when you would say it — then she
 * picks it out of four by its meaning, and where the phrase has a blank, picks
 * the missing word. Nothing here asks her to type: recall comes later, in
 * review, once she has recognised the thing a few times. Nothing here is
 * graded either. Finishing is what hands the items to the scheduler; until
 * then she can leave without consequence.
 */
type Step =
  | { kind: "intro" }
  | { kind: "item"; index: number }
  | { kind: "choose"; index: number }
  | { kind: "practice"; index: number }
  | { kind: "done" };

type LessonItem = LessonView["items"][number];

/** Long enough to see the tick and hear the start of the phrase; short enough not to wait. */
const ADVANCE_AFTER_MS = 1100;

export function LessonPlayer({
  lesson,
  autoplayAudio,
}: {
  lesson: LessonView;
  autoplayAudio: boolean;
}) {
  const t = useTranslations("lessons");
  const router = useRouter();

  const steps = useMemo<Step[]>(() => {
    const list: Step[] = [{ kind: "intro" }];
    lesson.items.forEach((item, index) => {
      list.push({ kind: "item", index });
      if (item.choices) list.push({ kind: "choose", index });
      if (item.practice?.options.length) list.push({ kind: "practice", index });
    });
    list.push({ kind: "done" });
    return list;
  }, [lesson.items]);

  const [acknowledgedSkip, setAcknowledgedSkip] = useState(lesson.skippedLessons.length === 0);
  const [position, setPosition] = useState(() =>
    startPosition(lesson.cursor, steps.length, lesson.status === "completed"),
  );
  const [cardsCreated, setCardsCreated] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();

  const step = steps[position] as Step;

  /** What each of the lesson's phrases means, for explaining a wrong pick. */
  const meanings = useMemo(
    () => new Map(lesson.items.map((item) => [item.slovene, item.german])),
    [lesson.items],
  );

  useEffect(() => {
    void beginLesson({ lessonId: lesson.id });
  }, [lesson.id]);

  const go = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, steps.length - 1));
      setPosition(clamped);
      void saveLessonCursor({ lessonId: lesson.id, cursor: clamped });
    },
    [lesson.id, steps.length],
  );

  const complete = useCallback(() => {
    startTransition(async () => {
      const result = await finishLesson({ lessonId: lesson.id });
      setCardsCreated(result.cardsCreated);
      go(steps.length - 1);
    });
  }, [go, lesson.id, steps.length]);

  /** Forward from the current step; from the last one, forward is finishing. */
  const forward = useCallback(() => {
    if (position === steps.length - 2) complete();
    else go(position + 1);
  }, [complete, go, position, steps.length]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement) return;
      const intent = keyIntent(event.key, { position, stepCount: steps.length, pending });
      if (intent === "forward") forward();
      if (intent === "back") go(position - 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [forward, go, pending, position, steps.length]);

  /*
   * Skipping ahead is allowed — the brief is explicit that lessons are ordered
   * but not gated. It just says so once, warmly, before she starts.
   */
  if (!acknowledgedSkip) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-6 py-10">
        <h1 className="text-xl font-semibold tracking-tight">{t("skipWarningTitle")}</h1>
        <p className="text-muted-foreground">
          {t("skipWarningBody", { count: lesson.skippedLessons.length })}
        </p>
        <div className="flex flex-col gap-3">
          <Button size="lg" block onClick={() => setAcknowledgedSkip(true)}>
            {t("skipWarningContinue")}
          </Button>
          <Button asChild variant="ghost" block>
            <Link href="/lessons">{t("skipWarningBack")}</Link>
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-4"
      style={{ paddingBottom: "max(env(safe-area-inset-bottom), 1.5rem)" }}
    >
      <header className="flex items-center gap-3">
        <Link
          href="/lessons"
          aria-label={t("leave")}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card text-foreground transition-colors hover:bg-secondary"
        >
          <X className="size-5" />
        </Link>
        <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${(position / (steps.length - 1)) * 100}%` }}
          />
        </div>
        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
          {position + 1} / {steps.length}
        </span>
      </header>

      {lesson.unit && step.kind !== "intro" ? (
        <p className="mt-5 text-sm text-muted-foreground">
          {lesson.titleDe} · {lesson.unit.titleDe}
        </p>
      ) : null}

      <div className="flex flex-1 flex-col justify-center py-8">
        {step.kind === "intro" ? (
          <IntroStep lesson={lesson} labels={{ intro: t("intro"), goal: t("goal"), grammar: t("grammarNote") }} />
        ) : null}

        {step.kind === "item" ? (
          <ItemStep
            // Keyed per item so the card — and the audio element inside it —
            // starts fresh rather than being reconciled onto the previous one.
            key={step.index}
            item={lesson.items[step.index] as LessonView["items"][number]}
            autoplayAudio={autoplayAudio}
            label={t("newItems")}
          />
        ) : null}

        {step.kind === "choose" || step.kind === "practice" ? (
          <ChoiceQuestion
            key={`${step.kind}-${step.index}`}
            item={lesson.items[step.index] as LessonItem}
            kind={step.kind}
            meanings={meanings}
            autoplayAudio={autoplayAudio}
            onCorrect={forward}
          />
        ) : null}

        {step.kind === "done" ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{t("finished.title")}</h1>
            <p className="text-muted-foreground">
              {t("finished.body", { count: cardsCreated ?? lesson.items.length })}
            </p>
          </div>
        ) : null}
      </div>

      <footer className="flex flex-col gap-3">
        {step.kind === "done" ? (
          <>
            <Button asChild size="lg" block className="h-14 rounded-2xl font-bold">
              <Link href="/review">{t("finished.review")}</Link>
            </Button>
            <Button variant="ghost" block onClick={() => router.push("/lessons")}>
              {t("finished.next")}
            </Button>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="size-14 rounded-2xl border-0 bg-card"
              onClick={() => go(position - 1)}
              disabled={position === 0}
              aria-label={t("back")}
            >
              <ArrowLeft />
            </Button>

            {step.kind === "choose" || step.kind === "practice" ? (
              // Lessons never gate: she can move on without picking. Quiet,
              // because picking is the thing worth doing here.
              <Button
                variant="ghost"
                size="lg"
                className="h-14 flex-1 rounded-2xl font-bold"
                onClick={forward}
                disabled={pending}
              >
                {t("choice.skip")}
              </Button>
            ) : position === steps.length - 2 ? (
              <Button
                size="lg"
                className="h-14 flex-1 rounded-2xl font-bold"
                onClick={complete}
                disabled={pending}
              >
                {t("finish")}
              </Button>
            ) : (
              <Button
                size="lg"
                className="h-14 flex-1 rounded-2xl font-bold"
                onClick={() => go(position + 1)}
              >
                {t("next")}
                <ArrowRight />
              </Button>
            )}
          </div>
        )}
      </footer>
    </main>
  );
}

function IntroStep({
  lesson,
  labels,
}: {
  lesson: LessonView;
  labels: { intro: string; goal: string; grammar: string };
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {lesson.unit ? (
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {lesson.unit.titleDe}
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight">{lesson.titleDe}</h1>
      </div>

      {lesson.goalDe ? (
        <div className="rounded-lg border-l-2 border-accent bg-accent-soft/40 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {labels.goal}
          </p>
          <p className="mt-1 leading-relaxed">{lesson.goalDe}</p>
        </div>
      ) : null}

      {lesson.introDe ? <SimpleMarkdown content={lesson.introDe} /> : null}

      {lesson.grammarNotes.map((note) => (
        <details
          key={note.slug}
          className="rounded-lg border border-border bg-card px-4 py-3"
        >
          {/* Grammar is always available and never blocks practice. */}
          <summary className="cursor-pointer list-none text-sm font-medium">
            <span className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
              {labels.grammar}
            </span>
            <span className="mt-1 block">{note.titleDe}</span>
          </summary>
          <SimpleMarkdown content={note.bodyDe} className="mt-3 text-sm" />
        </details>
      ))}
    </div>
  );
}

function ItemStep({
  item,
  autoplayAudio,
  label,
}: {
  item: LessonView["items"][number];
  autoplayAudio: boolean;
  label: string;
}) {
  const t = useTranslations("review");

  return (
    <div className="flex flex-col items-center gap-7 text-center">
      <div className="flex flex-col items-center gap-2.5">
        <p className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold uppercase tracking-[0.1em] text-accent-soft-foreground">
          {label}
        </p>
        <h1 lang="sl" className="slovene mt-1.5 text-balance text-5xl font-semibold leading-[1.05]">
          {item.slovene}
        </h1>
        <p className="text-xl text-muted-foreground">{item.german}</p>
      </div>

      {item.register !== "standard" ? (
        <p className="rounded-full bg-secondary px-3 py-1 text-xs text-secondary-foreground">
          {t(`register.${item.register}` as "register.colloquial")}
          {item.regionLabel ? ` · ${item.regionLabel}` : ""}
        </p>
      ) : null}

      <AudioPlayer
        sources={item.audio}
        autoplay={autoplayAudio}
        labels={{
          play: t("audio.play"),
          pause: t("audio.pause"),
          replay: t("audio.replay"),
          slow: t("audio.slow"),
          slowShort: t("audio.slowShort"),
          otherVoices: t("audio.otherVoices"),
          generatedVoice: t("audio.generatedVoice"),
          unavailable: t("audio.unavailable"),
        }}
      />

      {/* The context note is the thing that makes a phrase memorable. */}
      {item.contextNote || item.teachingNoteDe || item.notes ? (
        <div className="flex w-full flex-col gap-1.5 rounded-2xl bg-card px-4.5 py-4 text-left">
          {item.contextNote ? (
            <>
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">
                {t("context")}
              </p>
              <p className="leading-relaxed">{item.contextNote}</p>
            </>
          ) : null}
          {item.teachingNoteDe ? (
            <p className="text-sm leading-relaxed text-muted-foreground">{item.teachingNoteDe}</p>
          ) : null}
          {item.notes ? (
            <p className="text-sm leading-relaxed text-muted-foreground">{item.notes}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * "Which one is it?" and "which word is missing?", asked as a pick.
 *
 * A wrong pick is information, not a mark: the option stays on screen with
 * its meaning underneath and she tries again. A right one ticks, plays the
 * phrase once more, and moves on by itself — an extra "Weiter" after a
 * correct tap is a tap that teaches nothing.
 */
function ChoiceQuestion({
  item,
  kind,
  meanings,
  autoplayAudio,
  onCorrect,
}: {
  item: LessonItem;
  kind: "choose" | "practice";
  meanings: Map<string, string>;
  autoplayAudio: boolean;
  onCorrect: () => void;
}) {
  const t = useTranslations("lessons.choice");
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const practice = kind === "practice" ? item.practice : null;
  const options = (practice ? practice.options : item.choices) ?? [];
  const answer = practice ? practice.answer : item.slovene;

  const pick = (option: string) => {
    if (solved || wrong.includes(option)) return;
    if (gradeChoice(option, [answer]).verdict !== "correct") {
      setWrong((list) => [...list, option]);
      return;
    }
    setSolved(true);
    // Hearing it again at the moment she finds it is the cheapest repetition
    // there is — unless she has asked for silence.
    const source = item.audio[0];
    if (autoplayAudio && source) {
      void new Audio(source.src).play().catch(() => undefined);
    }
    timer.current = setTimeout(onCorrect, ADVANCE_AFTER_MS);
  };

  const sentence = practice
    ? item.slovene
        .split(/\s+/)
        .map((token, index) =>
          index === practice.position ? (solved ? practice.answer : "____") : token,
        )
        .join(" ")
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold uppercase tracking-[0.1em] text-accent-soft-foreground">
          {kind === "choose" ? t("chooseLabel") : t("missingLabel")}
        </p>
        {/* Low stakes, and it says so: nothing here reaches the scheduler. */}
        <p className="text-sm text-muted-foreground">{t("notCounted")}</p>
      </div>

      {sentence ? (
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 lang="sl" className="slovene text-balance text-3xl font-semibold leading-snug">
            {sentence}
          </h1>
          <p className="text-lg text-muted-foreground">{item.german}</p>
          {practice?.hintDe ? (
            <p className="rounded-xl bg-card px-3.5 py-2 text-sm text-muted-foreground">
              {practice.hintDe}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {t("chooseQuestion")}
          </p>
          <h1 className="text-balance text-4xl font-bold leading-tight tracking-tight">
            {item.german}
          </h1>
        </div>
      )}

      <div
        role="group"
        aria-label={t("options")}
        className={cn("grid gap-2.5", practice ? "grid-cols-2" : "grid-cols-1")}
      >
        {options.map((option) => {
          const isWrong = wrong.includes(option);
          const isRight = solved && option === answer;
          const meaning = isWrong && kind === "choose" ? meanings.get(option) : undefined;
          return (
            <button
              key={option}
              type="button"
              onClick={() => pick(option)}
              aria-disabled={isWrong || solved || undefined}
              data-choice={isWrong ? "wrong" : isRight ? "right" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 px-4 py-2.5 text-center transition-colors",
                isRight
                  ? "border-primary bg-primary-soft text-primary"
                  : isWrong
                    ? "border-transparent bg-secondary text-muted-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary",
              )}
            >
              <span lang="sl" className="slovene flex items-center gap-2 text-xl font-semibold">
                {isRight ? <Check className="size-5" strokeWidth={3} aria-hidden /> : null}
                {option}
              </span>
              {meaning ? <span className="text-sm">{t("means", { german: meaning })}</span> : null}
            </button>
          );
        })}
      </div>

      {/* Spoken feedback for screen readers; the buttons carry it visually. */}
      <p aria-live="polite" className="min-h-5 text-center text-sm text-muted-foreground">
        {solved ? t("right") : wrong.length ? t("tryAnother") : ""}
      </p>
    </div>
  );
}
