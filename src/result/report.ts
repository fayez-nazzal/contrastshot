import { crossCheck, trust } from "../verdict/trust";
import { verdict, worstStatus } from "../verdict/verdict";
import type { ElementMeasurement } from "../measurement/probe";
import type { Status } from "./exit-codes";

export type ElementReport = {
  selector: string;
  status: string;
  detail: string | null;
  target: string | null;
  element: ElementMeasurement["element"];
  fg: string | null;
  bg: string | null;
  ratio: { dominant: number; worst: number } | null;
  pass: boolean | null;
  trusted: boolean | null;
  trustReason: string | null;
  samples: number | null;
  shot: string | null;
};

export type BuiltReport = {
  elementReports: ElementReport[];
  overallStatus: Status;
};

const buildMeasuredReport = (entry: ElementMeasurement, threshold: number): { report: ElementReport; status: Status } => {
  const pixel = entry.pixel!;
  const dom = entry.dom!;
  const { agree } = crossCheck(pixel, dom);
  const elementTrust = trust({
    agree,
    maskSource: entry.maskSource || "eroded",
    stablePixels: true,
    targetAmbiguous: false,
    domUnreliableReason: dom.reason,
  });
  const dominant = Math.round(pixel.dominantRatio * 100) / 100;
  const worst = Math.round(pixel.worstRatio * 100) / 100;
  const elementVerdict = verdict({ dominant, worst }, threshold, elementTrust);
  const report: ElementReport = {
    selector: entry.selector,
    status: entry.status,
    detail: null,
    target: entry.target,
    element: entry.element,
    fg: pixel.dominantFg,
    bg: pixel.dominantBg,
    ratio: { dominant, worst },
    pass: elementVerdict.pass,
    trusted: elementVerdict.trusted,
    trustReason: elementVerdict.reason,
    samples: pixel.sampleCount,
    shot: null,
  };
  return { report, status: elementVerdict.status };
};

export const buildReport = (elements: ElementMeasurement[], threshold: number): BuiltReport => {
  const elementReports: ElementReport[] = [];
  const statuses: Status[] = [];
  for (const entry of elements) {
    if ("measured" !== entry.status) {
      statuses.push("unmeasurable");
      elementReports.push({
        selector: entry.selector,
        status: entry.status,
        detail: entry.detail,
        target: null,
        element: null,
        fg: null,
        bg: null,
        ratio: null,
        pass: null,
        trusted: null,
        trustReason: null,
        samples: null,
        shot: null,
      });
    } else {
      const built = buildMeasuredReport(entry, threshold);
      statuses.push(built.status);
      elementReports.push(built.report);
    }
  }
  return { elementReports, overallStatus: worstStatus(statuses) };
};
