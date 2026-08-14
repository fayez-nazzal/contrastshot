import type { Bitmap } from "../occlusion/bitmap";
import type { Rgb, RgbaLayer } from "../contrast/color";
import type { PairMeasurement } from "../occlusion/samples";

export type MeasureOptions = {
  url: string;
  selectors: string[];
  bgSelector?: string;
  target: string;
  state?: string;
  cookies?: string;
  script?: string;
  wait: string;
  delay: number;
  timeout: number;
  scale: number;
  headed: boolean;
};

export type ElementIdentity = {
  outerHtml: string;
  role: string | null;
  name: string | null;
  box: { x: number; y: number; width: number; height: number } | null;
  finalUrl: string;
};

export type RawDomColors = {
  fgRaw: RgbaLayer | null;
  layers: RgbaLayer[];
  sawImage: boolean;
  unreliable: boolean;
  reason: string | null;
};

export type ProbeElement = unknown;

export type OpenOutcome =
  | { ok: true }
  | { ok: false; detail: string };

export type LocateOutcome =
  | { found: true; element: ProbeElement }
  | { found: false; detail: string };

export type ElementMeasurement = {
  selector: string;
  status: "measured" | "not-found" | "no-pixels";
  detail: string;
  target: string;
  pixel: PairMeasurement | null;
  dom: RawDomColors | null;
  visibleShot: Bitmap | null;
  mask: Uint8Array | null;
  maskSource: "raw" | "eroded" | null;
  element: ElementIdentity | null;
};

export type MeasureResult = {
  status: "measured" | "not-found" | "auth-rejected" | "no-pixels";
  detail: string;
  elements: ElementMeasurement[];
};

export type ElementProbe = {
  open: (options: MeasureOptions) => Promise<OpenOutcome>;
  locate: (selector: string) => Promise<LocateOutcome>;
  resolveTarget: (element: ProbeElement, requested: string) => Promise<string>;
  withState: <T>(element: ProbeElement, state: string | undefined, body: () => Promise<T>) => Promise<T>;
  shootPair: (element: ProbeElement, target: string) => Promise<{ visible: Bitmap; hidden: Bitmap }>;
  sampleBackdrop: (bgSelector: string) => Promise<Rgb | null>;
  readColors: (element: ProbeElement, target: string) => Promise<RawDomColors>;
  identify: (element: ProbeElement) => Promise<ElementIdentity>;
  detectLoginForm: () => Promise<boolean>;
  close: () => Promise<void>;
};
