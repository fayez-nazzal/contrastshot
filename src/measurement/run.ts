import { extract } from "../occlusion/extract";
import { contrastRatio } from "../contrast/ratio";
import { hexToRgb } from "../contrast/color";
import type { Rgb } from "../contrast/color";
import type { ElementMeasurement, ElementProbe, MeasureOptions, MeasureResult } from "./probe";
import type { DomCheck } from "./probe";
import type { PairMeasurement } from "../occlusion/samples";

const measureElement = async (probe: ElementProbe, selector: string, options: MeasureOptions, bgOverride: Rgb | null): Promise<ElementMeasurement> => {
  const result: ElementMeasurement = {
    selector,
    status: "not-found",
    detail: "",
    target: options.target,
    pixel: null,
    dom: null,
    visibleShot: null,
    mask: null,
    element: null,
  };
  const located = await probe.locate(selector);
  if (!located.found) {
    result.detail = located.detail;
    return result;
  }
  const target = await probe.resolveTarget(located.element, options.target);
  result.target = target;
  const shot = await probe.withState(located.element, options.state, async () => {
    return await probe.shootPair(located.element, target);
  });
  const extraction = extract(shot.visible, shot.hidden, bgOverride || undefined);
  if (!extraction.pixel) {
    result.status = "no-pixels";
    result.detail = "occlusion diff produced zero foreground pixels";
    return result;
  }
  const dom = await probe.readColors(located.element, target);
  const identity = await probe.identify(located.element);
  result.status = "measured";
  result.pixel = extraction.pixel;
  result.dom = dom;
  result.visibleShot = shot.visible;
  result.mask = extraction.mask;
  result.element = identity;
  return result;
};

export const run = async (probe: ElementProbe, options: MeasureOptions): Promise<MeasureResult> => {
  const result: MeasureResult = { status: "not-found", detail: "", elements: [] };
  try {
    const opened = await probe.open(options);
    if (!opened.ok) {
      result.status = "auth-rejected";
      result.detail = opened.detail;
      return result;
    }
    let bgOverride: Rgb | null = null;
    if (options.bgSelector) {
      bgOverride = await probe.sampleBackdrop(options.bgSelector);
    }
    for (const selector of options.selectors) {
      const measurement = await measureElement(probe, selector, options, bgOverride);
      result.elements.push(measurement);
    }
    const measuredCount = result.elements.filter((entry) => {
      return "measured" === entry.status;
    }).length;
    if (measuredCount > 0) {
      result.status = "measured";
      result.detail = `${measuredCount}/${result.elements.length} elements measured`;
    } else {
      const isLoginForm = await probe.detectLoginForm();
      if (isLoginForm) {
        result.status = "auth-rejected";
        result.detail = "landed on a login form, cookies were rejected";
      } else {
        result.status = "not-found";
        if (result.elements.length > 0 && "no-pixels" === result.elements[0].status) {
          result.status = "no-pixels";
        }
        result.detail = result.elements.map((entry) => {
          return `${entry.selector}: ${entry.detail}`;
        }).join(" | ");
      }
    }
  } finally {
    await probe.close();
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

export const crossCheck = (pixel: PairMeasurement, dom: DomCheck): { engineDom: number | null; agree: boolean | null } => {
  let engineDom: number | null = null;
  if (!dom.unreliable && dom.fg && dom.bg) {
    engineDom = contrastRatio(hexToRgb(dom.fg), hexToRgb(dom.bg));
  }
  const agree = ratioAgreement(pixel.dominantRatio, engineDom);
  return { engineDom, agree };
};
