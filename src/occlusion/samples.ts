import { contrastRatio } from "../contrast/ratio";
import { hexToRgb, toHex } from "../contrast/color";
import { pixelAt } from "./bitmap";
import type { Bitmap } from "./bitmap";

export type PairMeasurement = {
  dominantFg: string;
  dominantBg: string;
  dominantRatio: number;
  worstRatio: number;
  sampleCount: number;
};

export const measurePairs = (visible: Bitmap, hidden: Bitmap, mask: Uint8Array): PairMeasurement | null => {
  const pairCounts = new Map<string, number>();
  const ratios: number[] = [];
  let sampleCount = 0;
  for (let index = 0; index < mask.length; index++) {
    if (mask[index] === 1) {
      const fg = pixelAt(visible, index);
      const bg = pixelAt(hidden, index);
      const key = `${toHex(fg)}|${toHex(bg)}`;
      const previous = pairCounts.get(key);
      let next = 1;
      if (previous) {
        next = previous + 1;
      }
      pairCounts.set(key, next);
      ratios.push(contrastRatio(fg, bg));
      sampleCount++;
    }
  }
  let result: PairMeasurement | null = null;
  if (sampleCount > 0) {
    let dominantKey = "";
    let dominantCount = 0;
    for (const [key, count] of pairCounts.entries()) {
      if (count > dominantCount) {
        dominantCount = count;
        dominantKey = key;
      }
    }
    const [dominantFg, dominantBg] = dominantKey.split("|");
    const fgRgb = hexToRgb(dominantFg);
    const bgRgb = hexToRgb(dominantBg);
    ratios.sort((a, b) => {
      return a - b;
    });
    const worstIndex = Math.floor(ratios.length * 0.05);
    result = {
      dominantFg,
      dominantBg,
      dominantRatio: contrastRatio(fgRgb, bgRgb),
      worstRatio: ratios[worstIndex],
      sampleCount,
    };
  }
  return result;
};
