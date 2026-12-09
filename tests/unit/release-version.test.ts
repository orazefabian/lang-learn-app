import { describe, expect, it } from "vitest";
import { bumpFor, levelOf, nextVersion } from "../../scripts/release/next-version";

describe("release version", () => {
  it("treats an unlabelled change as a patch, so a forgotten label still ships", () => {
    expect(levelOf([])).toBe("patch");
    expect(levelOf(["bug", "ux"])).toBe("patch");
  });

  it("reads the release labels, the biggest one winning", () => {
    expect(levelOf(["release: minor"])).toBe("minor");
    expect(levelOf(["release: skip"])).toBe("skip");
    expect(levelOf(["release: patch", "release: major"])).toBe("major");
  });

  it("takes the largest bump across every merged change", () => {
    expect(bumpFor([["release: patch"], ["release: minor"], []])).toBe("minor");
    expect(bumpFor([["release: skip"], []])).toBe("patch");
  });

  it("skips the release only when every change opted out", () => {
    expect(bumpFor([["release: skip"], ["documentation", "release: skip"]])).toBeNull();
    expect(bumpFor([])).toBeNull();
  });

  it("bumps semver and resets the lower parts", () => {
    expect(nextVersion("v0.5.1", "patch")).toBe("0.5.2");
    expect(nextVersion("0.5.1", "minor")).toBe("0.6.0");
    expect(nextVersion("v0.5.1", "major")).toBe("1.0.0");
  });

  it("refuses something that is not a release tag", () => {
    expect(() => nextVersion("v0.5", "patch")).toThrow();
    expect(() => nextVersion("v1.0.0-rc.1", "patch")).toThrow();
  });
});
