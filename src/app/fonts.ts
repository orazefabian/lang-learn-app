import { Atkinson_Hyperlegible_Next, Fraunces } from "next/font/google";

/**
 * Slovene is set in Fraunces and German in Atkinson Hyperlegible, everywhere.
 * The split is not decoration: it tells her at a glance which language she is
 * looking at, and Atkinson was drawn for legibility, which is what the language
 * she already reads needs.
 *
 * Both are self-hosted by next/font at build time — no request leaves the
 * server at runtime, which the offline mode depends on.
 */
export const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  // Variable across weight, optical size and Fraunces' own SOFT/WONK axes.
  axes: ["SOFT", "WONK", "opsz"],
  variable: "--font-fraunces",
  display: "swap",
});

// Triggers a "Failed to find font override values" build/dev warning —
// next/font's bundled metrics database doesn't have this font yet, so it
// skips the automatic fallback font. Cosmetic; see README's Stack section.
export const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-atkinson",
  display: "swap",
});
