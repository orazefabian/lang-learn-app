/**
 * Where the lesson player opens, and what the arrow keys do. Pure so the
 * keyboard path can be unit-tested without rendering the player.
 */

/**
 * The last step is the "Fertig." screen, which only a finished lesson may
 * show. A saved cursor that points at it on an unfinished lesson (the old
 * arrow-key bug) is pulled back to the "finish" step, so the lesson can still
 * be completed by touch.
 */
export function startPosition(cursor: number, stepCount: number, completed: boolean): number {
  const last = stepCount - 1;
  const clamped = Math.max(0, Math.min(cursor, last));
  if (!completed && clamped === last && last > 0) return last - 1;
  return clamped;
}

export type KeyIntent = "forward" | "back" | "ignore";

/**
 * Right arrow means the same as the on-screen button, which on the last
 * content step is finishing. While finishing is in flight, or on the done
 * screen, a held key must not do anything a second time.
 */
export function keyIntent(
  key: string,
  state: { position: number; stepCount: number; pending: boolean },
): KeyIntent {
  const onDone = state.position >= state.stepCount - 1;
  if (key === "ArrowRight") return state.pending || onDone ? "ignore" : "forward";
  if (key === "ArrowLeft") return state.pending || onDone ? "ignore" : "back";
  return "ignore";
}
