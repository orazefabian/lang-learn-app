import { expect, test } from "@playwright/test";
import { LEARNER, login } from "./helpers";

/**
 * A lesson, start to finish.
 *
 * The thing being checked at the end is not the congratulation screen — it is
 * that finishing put the lesson's items into her deck, which is the whole
 * point of a lesson existing.
 */
test("she works through a lesson and its items land in her deck", async ({ page }) => {
  await login(page, LEARNER);

  await page.goto("/lessons");
  // The lesson she is up to carries the one big button on the page.
  const firstLesson = page.getByRole("link", { name: /^(anfangen|weitermachen)/i }).first();
  await expect(firstLesson).toBeVisible();
  await firstLesson.click();

  await expect(page).toHaveURL(/\/lessons\/[^/]+$/);

  // Step through however many cards this lesson has.
  for (let step = 0; step < 40; step += 1) {
    const finish = page.getByRole("button", { name: "Lektion abschließen" });
    if (await finish.isVisible().catch(() => false)) {
      await finish.click();
      break;
    }

    const next = page.getByRole("button", { name: /weiter|nächste/i }).first();
    if (await next.isVisible().catch(() => false)) {
      await next.click();
      continue;
    }

    // Nothing in a lesson asks her to type (issue 51): practice is a pick.
    await expect(page.getByRole("textbox")).toHaveCount(0);

    const choices = page.getByRole("group", { name: "Antwortmöglichkeiten" });
    if (await choices.isVisible().catch(() => false)) {
      // Tap through the options until the right one ticks; a wrong one stays
      // on screen marked, and the right one moves the lesson on by itself.
      const options = choices.getByRole("button");
      for (let index = 0; index < (await options.count()); index += 1) {
        await options.nth(index).click();
        if (await choices.locator('[data-choice="right"]').count()) break;
      }
      // The next step may be another pick, so wait for this one's tick to go.
      await expect(choices.locator('[data-choice="right"]')).toHaveCount(0, { timeout: 5_000 });
      continue;
    }

    break;
  }

  await expect(page.getByText("Fertig.")).toBeVisible();
  // Framed as what she can now practise, never as a score.
  await expect(page.getByText(/in deinen Wiederholungen/i)).toBeVisible();
});
