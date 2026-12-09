/*
 * Works out the next release version from the changes merged since the last
 * one. Every pull request says how big it is with one label — `release: major`,
 * `release: minor`, `release: patch` or `release: skip` — and the release takes
 * the largest. An unlabelled pull request, or a commit pushed straight to
 * main, counts as a patch: forgetting the label should still ship the fix,
 * never hold it back.
 *
 * Labels rather than Conventional Commit prefixes, because the history here is
 * written as plain sentences ("Give the turtle button a real slow rendition")
 * and squash merges take their subject from the pull request title; a label can
 * be changed after review without rewriting anything.
 *
 * Runs under Node's built-in type stripping (`node scripts/release/next-version.ts`),
 * so the release workflow needs no `pnpm install`. That is also why it imports
 * nothing from `src/`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Bump = "major" | "minor" | "patch";
export type Level = Bump | "skip";

export const RELEASE_LABELS: Record<string, Level> = {
  "release: major": "major",
  "release: minor": "minor",
  "release: patch": "patch",
  "release: skip": "skip",
};

const ORDER: Level[] = ["skip", "patch", "minor", "major"];

/** One change's level. The biggest label wins if a pull request carries several. */
export function levelOf(labels: readonly string[]): Level {
  const levels = labels.map((label) => RELEASE_LABELS[label.trim().toLowerCase()]);
  const known = levels.filter((level): level is Level => level !== undefined);
  if (known.length === 0) return "patch";
  return known.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a));
}

/** The release's bump, or null when every change opted out of a release. */
export function bumpFor(changes: readonly (readonly string[])[]): Bump | null {
  let highest: Level = "skip";
  for (const labels of changes) {
    const level = levelOf(labels);
    if (ORDER.indexOf(level) > ORDER.indexOf(highest)) highest = level;
  }
  return highest === "skip" ? null : highest;
}

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;

export function nextVersion(current: string, bump: Bump): string {
  const match = SEMVER.exec(current.trim());
  if (!match) throw new Error(`not a release version: ${current}`);
  const [major, minor, patch] = match.slice(1).map(Number) as [number, number, number];
  switch (bump) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
  }
}

/*
 * CLI: `node scripts/release/next-version.ts <current> [override] < changes.json`
 * where changes.json is an array of label arrays, one per pull request or
 * stray commit. Prints the next version without a `v`, or nothing when the
 * release is skipped. An override (patch/minor/major) replaces the labels —
 * that is the manual "release now, at this size" escape hatch.
 */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [current = "", override = ""] = process.argv.slice(2);
  let bump: Bump | null;
  if (override === "major" || override === "minor" || override === "patch") {
    bump = override;
  } else {
    const changes = JSON.parse(readFileSync(0, "utf8")) as string[][];
    bump = bumpFor(changes);
  }
  if (bump) process.stdout.write(`${nextVersion(current, bump)}\n`);
}
