import { contrastRatio } from "../contrast/ratio";
import { compositeLayers, compositeOver } from "../contrast/color";
import type { PairMeasurement } from "../occlusion/samples";
import type { RawDomColors } from "../measurement/probe";

export type TrustReason = "engine-disagreement" | "unstable-pixels" | "raw-mask-fallback" | "ambiguous-target" | "raster-foreground";

export type TrustSignals = {
  agree: boolean | null;
  maskSource: "raw" | "eroded";
  stablePixels: boolean;
  targetAmbiguous: boolean;
  domUnreliableReason: string | null;
};

export type Trust = {
  trusted: boolean;
  reason: TrustReason | null;
};

const RASTER_FOREGROUND_REASON = "raster image foreground";

export const trust = (signals: TrustSignals): Trust => {
  let result: Trust = { trusted: true, reason: null };
  if (false === signals.agree) {
    result = { trusted: false, reason: "engine-disagreement" };
  } else if (!signals.stablePixels) {
    result = { trusted: false, reason: "unstable-pixels" };
  } else if ("raw" === signals.maskSource) {
    result = { trusted: false, reason: "raw-mask-fallback" };
  } else if (signals.targetAmbiguous) {
    result = { trusted: false, reason: "ambiguous-target" };
  } else if (RASTER_FOREGROUND_REASON === signals.domUnreliableReason) {
    result = { trusted: false, reason: "raster-foreground" };
  }
  return result;
};

export const ratioAgreement = (pixelRatio: number, domRatio: number | null): boolean | null => {
  let agreement: boolean | null = null;
  if (domRatio !== null) {
    const tolerance = Math.max(0.3, pixelRatio * 0.1);
    agreement = Math.abs(pixelRatio - domRatio) <= tolerance;
  }
  return agreement;
};

export const crossCheck = (pixel: PairMeasurement, dom: RawDomColors): { engineDom: number | null; agree: boolean | null } => {
  let engineDom: number | null = null;
  if (!dom.unreliable && dom.fgRaw) {
    const composedBg = compositeLayers(dom.layers);
    const fgOnBg = compositeOver(dom.fgRaw, composedBg);
    engineDom = contrastRatio(fgOnBg, composedBg);
  }
  const agree = ratioAgreement(pixel.dominantRatio, engineDom);
  return { engineDom, agree };
};
