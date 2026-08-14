import type { Bitmap } from "./bitmap";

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

export type MaskChoice = {
  mask: Uint8Array;
  source: "raw" | "eroded";
};

export const pickMask = (raw: Uint8Array, eroded: Uint8Array): MaskChoice => {
  let count = 0;
  for (let index = 0; index < eroded.length; index++) {
    count += eroded[index];
  }
  let choice: MaskChoice = { mask: eroded, source: "eroded" };
  if (count < MIN_ERODED_SAMPLES) {
    choice = { mask: raw, source: "raw" };
  }
  return choice;
};
