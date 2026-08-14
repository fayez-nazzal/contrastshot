import { PNG } from "pngjs";
import type { Rgb } from "../contrast/color";

export type Bitmap = {
  width: number;
  height: number;
  data: Uint8Array;
};

export const pixelAt = (bitmap: Bitmap, index: number): Rgb => {
  const offset = index * 4;
  return {
    r: bitmap.data[offset],
    g: bitmap.data[offset + 1],
    b: bitmap.data[offset + 2],
  };
};

export const decodeShot = (buffer: Buffer): Bitmap => {
  const png = PNG.sync.read(buffer);
  return {
    width: png.width,
    height: png.height,
    data: new Uint8Array(png.data),
  };
};
