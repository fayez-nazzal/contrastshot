import type { Rgb } from "./color";

const channelToLinear = (value: number): number => {
  const scaled = value / 255;
  let result: number;
  if (scaled <= 0.04045) {
    result = scaled / 12.92;
  } else {
    result = Math.pow((scaled + 0.055) / 1.055, 2.4);
  }
  return result;
};

export const relativeLuminance = (color: Rgb): number => {
  const red = channelToLinear(color.r);
  const green = channelToLinear(color.g);
  const blue = channelToLinear(color.b);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

export const contrastRatio = (a: Rgb, b: Rgb): number => {
  const luminanceA = relativeLuminance(a);
  const luminanceB = relativeLuminance(b);
  const lighter = Math.max(luminanceA, luminanceB);
  const darker = Math.min(luminanceA, luminanceB);
  return (lighter + 0.05) / (darker + 0.05);
};
