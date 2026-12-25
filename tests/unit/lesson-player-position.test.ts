import { describe, expect, it } from "vitest";
import { keyIntent, startPosition } from "@/lib/lessons/player-position";

describe("startPosition", () => {
  it("opens an unfinished lesson saved on the done step at the finish step", () => {
    expect(startPosition(9, 10, false)).toBe(8);
    expect(startPosition(99, 10, false)).toBe(8);
  });
  it("leaves a finished lesson and ordinary cursors alone", () => {
    expect(startPosition(9, 10, true)).toBe(9);
    expect(startPosition(4, 10, false)).toBe(4);
    expect(startPosition(-1, 10, false)).toBe(0);
  });
});

describe("keyIntent", () => {
  const base = { position: 8, stepCount: 10, pending: false };
  it("moves forward with the right arrow, which on the last content step finishes", () => {
    expect(keyIntent("ArrowRight", base)).toBe("forward");
    expect(keyIntent("ArrowLeft", base)).toBe("back");
  });
  it("ignores keys while finishing and on the done screen", () => {
    expect(keyIntent("ArrowRight", { ...base, pending: true })).toBe("ignore");
    expect(keyIntent("ArrowRight", { ...base, position: 9 })).toBe("ignore");
    expect(keyIntent("a", base)).toBe("ignore");
  });
});
