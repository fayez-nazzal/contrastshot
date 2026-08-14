import { describe, expect, it } from "bun:test";
import { contrastRatio, relativeLuminance, thresholdForRule, toHex } from "../src/wcag";
import { diffMask, erodeMask, hexToRgb, measurePairs } from "../src/diff";
import type { Bitmap } from "../src/diff";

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

const solidBitmap = (width: number, height: number, hex: string): Bitmap => {
  const color = hexToRgb(hex);
  const data = new Uint8Array(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    data[index * 4] = color.r;
    data[index * 4 + 1] = color.g;
    data[index * 4 + 2] = color.b;
    data[index * 4 + 3] = 255;
  }
  return { width, height, data };
};

const paintRect = (bitmap: Bitmap, x0: number, y0: number, w: number, h: number, hex: string) => {
  const color = hexToRgb(hex);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const offset = (y * bitmap.width + x) * 4;
      bitmap.data[offset] = color.r;
      bitmap.data[offset + 1] = color.g;
      bitmap.data[offset + 2] = color.b;
    }
  }
};

describe("occlusion diff", () => {
  it("finds the foreground pixels and the true backdrop pair", () => {
    const hidden = solidBitmap(20, 20, "#ffffff");
    const visible = solidBitmap(20, 20, "#ffffff");
    paintRect(visible, 5, 5, 10, 10, "#919eba");
    const mask = diffMask(visible, hidden);
    const eroded = erodeMask(mask, 20, 20);
    const measured = measurePairs(visible, hidden, eroded);
    expect(measured).not.toBeNull();
    expect(measured!.dominantFg).toBe("#919eba");
    expect(measured!.dominantBg).toBe("#ffffff");
    expect(measured!.dominantRatio).toBeGreaterThan(2.68);
    expect(measured!.dominantRatio).toBeLessThan(2.71);
  });

  it("erosion drops single pixel noise", () => {
    const hidden = solidBitmap(20, 20, "#ffffff");
    const visible = solidBitmap(20, 20, "#ffffff");
    paintRect(visible, 3, 3, 1, 1, "#000000");
    const mask = diffMask(visible, hidden);
    const eroded = erodeMask(mask, 20, 20);
    let count = 0;
    eroded.forEach((value) => {
      count += value;
    });
    expect(count).toBe(0);
  });

  it("identical shots produce no pairs", () => {
    const hidden = solidBitmap(10, 10, "#eeeeee");
    const visible = solidBitmap(10, 10, "#eeeeee");
    const mask = diffMask(visible, hidden);
    const measured = measurePairs(visible, hidden, mask);
    expect(measured).toBeNull();
  });

  it("worst ratio reflects the weakest gradient tail", () => {
    const hidden = solidBitmap(30, 10, "#ffffff");
    paintRect(hidden, 20, 0, 10, 10, "#bbbbbb");
    const visible = solidBitmap(30, 10, "#ffffff");
    paintRect(visible, 20, 0, 10, 10, "#bbbbbb");
    paintRect(visible, 2, 2, 26, 6, "#888888");
    const mask = diffMask(visible, hidden);
    const measured = measurePairs(visible, hidden, mask);
    expect(measured).not.toBeNull();
    expect(measured!.worstRatio).toBeLessThan(measured!.dominantRatio);
  });
});
