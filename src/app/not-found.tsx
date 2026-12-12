import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { atkinson, fraunces } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seite nicht gefunden · Dober dan",
};

/**
 * Next.js only reaches a locale-aware not-found.tsx for a `notFound()` call
 * made *within* that segment (e.g. an invalid locale in `[locale]/layout.tsx`).
 * A URL that simply doesn't match any route — most bad links and bookmarks —
 * is resolved before a locale is ever known, so it always renders this root
 * file instead. There's no `[locale]` param here to translate with, so the
 * copy is hardcoded in German, the app's default and only fallback language.
 *
 * Because it also sits outside the `[locale]` layout, it has to supply its own
 * `<html>` (with `lang`) and the same fonts, or the page would be read with
 * the wrong pronunciation and set in the browser default.
 */
export default function NotFound() {
  return (
    <html lang="de" className={`${fraunces.variable} ${atkinson.variable}`}>
      <body className="min-h-dvh antialiased">
        <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center gap-6 px-6 text-center">
          <h1 className="text-lg font-normal">Diese Seite gibt es nicht.</h1>
          <Button asChild size="lg">
            <Link href="/">Start</Link>
          </Button>
        </main>
      </body>
    </html>
  );
}
