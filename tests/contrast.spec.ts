import { describe, expect, it } from "bun:test";
import { contrastRatio, relativeLuminance } from "../src/contrast/ratio";
import { thresholdForRule } from "../src/contrast/threshold";
import { compositeLayers, compositeOver, hexToRgb, toHex } from "../src/contrast/color";

describe("contrastRatio", () => {
  it("black on white is 21", () => {
    const ratio = contrastRatio(hexToRgb("#000000"), hexToRgb("#ffffff"));
    expect(ratio).toBeCloseTo(21, 2);
  });

  it("white on white is 1", () => {
    const ratio = contrastRatio(hexToRgb("#ffffff"), hexToRgb("#ffffff"));
    expect(ratio).toBeCloseTo(1, 4);
  });

  it("matches the axe audit value for a muted nav icon", () => {
    const ratio = contrastRatio(hexToRgb("#919EBA"), hexToRgb("#FFFFFF"));
    expect(ratio).toBeGreaterThan(2.68);
    expect(ratio).toBeLessThan(2.71);
  });

  it("matches the axe audit value for the crown icon", () => {
    const ratio = contrastRatio(hexToRgb("#A08BF3"), hexToRgb("#EBEBFF"));
    expect(ratio).toBeGreaterThan(2.3);
    expect(ratio).toBeLessThan(2.5);
  });

  it("is symmetric", () => {
    const forward = contrastRatio(hexToRgb("#123456"), hexToRgb("#fedcba"));
    const backward = contrastRatio(hexToRgb("#fedcba"), hexToRgb("#123456"));
    expect(forward).toBeCloseTo(backward, 6);
  });
});

describe("relativeLuminance", () => {
  it("white is 1 and black is 0", () => {
    expect(relativeLuminance(hexToRgb("#ffffff"))).toBeCloseTo(1, 4);
    expect(relativeLuminance(hexToRgb("#000000"))).toBeCloseTo(0, 4);
  });
});

describe("thresholdForRule", () => {
  it("icon rules need 3", () => {
    expect(thresholdForRule("contrast-graphical-objects-icon-3-1")).toBe(3);
  });
  it("plain text rules need 4.5", () => {
    expect(thresholdForRule("color-contrast")).toBe(4.5);
  });
  it("large text needs 3", () => {
    expect(thresholdForRule("color-contrast-large-text")).toBe(3);
  });
  it("missing rule defaults to 4.5", () => {
    expect(thresholdForRule(undefined)).toBe(4.5);
  });
});

describe("toHex", () => {
  it("round trips", () => {
    expect(toHex(hexToRgb("#919eba"))).toBe("#919eba");
  });
});

describe("alpha compositing", () => {
  it("composites an opaque layer straight through", () => {
    const composed = compositeLayers([{ r: 10, g: 20, b: 30, a: 1 }]);
    expect(composed).toEqual({ r: 10, g: 20, b: 30 });
  });

  it("composites a translucent foreground over its background", () => {
    const onWhite = compositeOver({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255 });
    expect(onWhite.r).toBeCloseTo(127.5, 1);
  });
});
