import { diffMask, erodeMask, pickMask } from "./mask";
import { measurePairs } from "./samples";
import type { PairMeasurement } from "./samples";
import type { Bitmap } from "./bitmap";
import type { Rgb } from "../contrast/color";

export type ForegroundExtraction = {
  mask: Uint8Array;
  maskSource: "raw" | "eroded";
  pixel: PairMeasurement | null;
};

export const extract = (visible: Bitmap, hidden: Bitmap, bgOverride?: Rgb): ForegroundExtraction => {
  const rawMask = diffMask(visible, hidden);
  const eroded = erodeMask(rawMask, visible.width, visible.height);
  const choice = pickMask(rawMask, eroded);
  const pixel = measurePairs(visible, hidden, choice.mask, bgOverride);
  return { mask: choice.mask, maskSource: choice.source, pixel };
};
