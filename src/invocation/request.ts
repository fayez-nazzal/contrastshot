export const TARGET_MODES = ["auto", "text", "icon", "border"] as const;
export type TargetMode = (typeof TARGET_MODES)[number];

export const STATE_MODES = ["hover", "focus", "active"] as const;
export type StateMode = (typeof STATE_MODES)[number];

export const WAIT_MODES = ["load", "domcontentloaded", "networkidle"] as const;
export type WaitMode = (typeof WAIT_MODES)[number];

export const DEFAULT_TARGET: TargetMode = "auto";
export const DEFAULT_WAIT: WaitMode = "load";
export const DEFAULT_DELAY_MS = 0;
export const DEFAULT_TIMEOUT_MS = 30000;
export const DEFAULT_ELEMENT_TIMEOUT_MS = 10000;
export const DEFAULT_SCALE = 2;

export type Request = {
  urls: string[];
  selectors: string[];
  target: TargetMode;
  state: StateMode | undefined;
  rule: string | undefined;
  threshold: number | undefined;
  cookies: string | undefined;
  script: string | undefined;
  wait: WaitMode;
  delay: number;
  timeout: number;
  elementTimeout: number;
  scale: number;
  shot: string | undefined;
  headed: boolean;
  help: boolean;
};

export type UsageError = {
  kind: "usage-error";
  flag: string;
  value: string;
  message: string;
};
