import { contrastRatio, toHex } from "./wcag";
import type { Rgb } from "./wcag";

export type Bitmap = {
  width: number;
  height: number;
  data: Uint8Array;
};

export type PairMeasurement = {
  dominantFg: string;
  dominantBg: string;
  dominantRatio: number;
  worstRatio: number;
  sampleCount: number;
};

const DIFF_TOLERANCE = 12;

export const diffMask = (a: Bitmap, b: Bitmap): Uint8Array => {
  const pixelCount = a.width * a.height;
  const mask = new Uint8Array(pixelCount);
  for (let index = 0; index < pixelCount; index++) {
    const offset = index * 4;
    const deltaR = Math.abs(a.data[offset] - b.data[offset]);
    const deltaG = Math.abs(a.data[offset + 1] - b.data[offset + 1]);
    const deltaB = Math.abs(a.data[offset + 2] - b.data[offset + 2]);
    const delta = Math.max(deltaR, deltaG, deltaB);
    if (delta > DIFF_TOLERANCE) {
      mask[index] = 1;
    }
  }
  return mask;
};

export const erodeMask = (mask: Uint8Array, width: number, height: number): Uint8Array => {
  const eroded = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (mask[index] === 1) {
        const top = y > 0 && mask[index - width] === 1;
        const bottom = y < height - 1 && mask[index + width] === 1;
        const left = x > 0 && mask[index - 1] === 1;
        const right = x < width - 1 && mask[index + 1] === 1;
        if (top && bottom && left && right) {
          eroded[index] = 1;
        }
      }
    }
  }
  return eroded;
};

const MIN_ERODED_SAMPLES = 30;

export const pickMask = (raw: Uint8Array, eroded: Uint8Array): Uint8Array => {
  let count = 0;
  for (let index = 0; index < eroded.length; index++) {
    count += eroded[index];
  }
  let picked = eroded;
  if (count < MIN_ERODED_SAMPLES) {
    picked = raw;
  }
  return picked;
};

const pixelAt = (bitmap: Bitmap, index: number): Rgb => {
  const offset = index * 4;
  return {
    r: bitmap.data[offset],
    g: bitmap.data[offset + 1],
    b: bitmap.data[offset + 2],
  };
};

export const measurePairs = (visible: Bitmap, hidden: Bitmap, mask: Uint8Array, bgOverride?: Rgb): PairMeasurement | null => {
  const pairCounts = new Map<string, number>();
  const ratios: number[] = [];
  let sampleCount = 0;
  for (let index = 0; index < mask.length; index++) {
    if (mask[index] === 1) {
      const fg = pixelAt(visible, index);
      let bg = pixelAt(hidden, index);
      if (bgOverride) {
        bg = bgOverride;
      }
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

export const hexToRgb = (hex: string): Rgb => {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
};

export const dominantColor = (bitmap: Bitmap, mask?: Uint8Array): Rgb => {
  const counts = new Map<string, number>();
  const pixelCount = bitmap.width * bitmap.height;
  for (let index = 0; index < pixelCount; index++) {
    let included = true;
    if (mask) {
      included = mask[index] === 1;
    }
    if (included) {
      const color = pixelAt(bitmap, index);
      const key = toHex(color);
      const previous = counts.get(key);
      let next = 1;
      if (previous) {
        next = previous + 1;
      }
      counts.set(key, next);
    }
  }
  let dominantKey = "#ffffff";
  let dominantCount = 0;
  for (const [key, count] of counts.entries()) {
    if (count > dominantCount) {
      dominantCount = count;
      dominantKey = key;
    }
  }
  return hexToRgb(dominantKey);
};
