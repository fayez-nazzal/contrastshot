import { extract } from "../occlusion/extract";
import type { ElementMeasurement, ElementProbe, MeasureOptions, MeasureResult } from "./probe";

export type BatchEntry = {
  url: string;
  result: MeasureResult;
};

const measureElement = async (probe: ElementProbe, selector: string, options: MeasureOptions): Promise<ElementMeasurement> => {
  const result: ElementMeasurement = {
    selector,
    status: "not-found",
    detail: "",
    target: options.target,
    pixel: null,
    dom: null,
    visibleShot: null,
    mask: null,
    maskSource: null,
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
  const extraction = extract(shot.visible, shot.hidden);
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
  result.maskSource = extraction.maskSource;
  result.element = identity;
  return result;
};

const measure = async (probe: ElementProbe, options: MeasureOptions): Promise<MeasureResult> => {
  const result: MeasureResult = { status: "not-found", detail: "", elements: [] };
  {
    const opened = await probe.open(options);
    if (!opened.ok) {
      result.status = "auth-rejected";
      result.detail = opened.detail;
      return result;
    }
    for (const selector of options.selectors) {
      const measurement = await measureElement(probe, selector, options);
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
  }
  return result;
};

export const run = async (probe: ElementProbe, options: MeasureOptions): Promise<MeasureResult> => {
  let result: MeasureResult;
  try {
    result = await measure(probe, options);
  } finally {
    await probe.close();
  }
  return result;
};

export const runBatch = async (probe: ElementProbe, options: MeasureOptions, urls: string[]): Promise<BatchEntry[]> => {
  const entries: BatchEntry[] = [];
  try {
    for (const url of urls) {
      const result = await measure(probe, { ...options, url });
      entries.push({ url, result });
    }
  } finally {
    await probe.close();
  }
  return entries;
};
