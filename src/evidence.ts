import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PNG } from "pngjs";
import type { Bitmap } from "./occlusion/bitmap";

const TINT = { r: 255, g: 0, b: 200 };
const TINT_STRENGTH = 0.55;

export const writeEvidence = (path: string, shot: Bitmap, mask: Uint8Array) => {
  const png = new PNG({ width: shot.width, height: shot.height });
  shot.data.forEach((value, index) => {
    png.data[index] = value;
  });
  for (let index = 0; index < mask.length; index++) {
    if (mask[index] === 1) {
      const offset = index * 4;
      png.data[offset] = Math.round(TINT.r * TINT_STRENGTH + png.data[offset] * (1 - TINT_STRENGTH));
      png.data[offset + 1] = Math.round(TINT.g * TINT_STRENGTH + png.data[offset + 1] * (1 - TINT_STRENGTH));
      png.data[offset + 2] = Math.round(TINT.b * TINT_STRENGTH + png.data[offset + 2] * (1 - TINT_STRENGTH));
    }
  }
  mkdirSync(dirname(path), { recursive: true });
  const buffer = PNG.sync.write(png);
  Bun.write(path, buffer);
};
