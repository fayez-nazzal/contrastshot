import { parseArgs } from "node:util";
import {
  DEFAULT_DELAY_MS,
  DEFAULT_ELEMENT_TIMEOUT_MS,
  DEFAULT_SCALE,
  DEFAULT_TARGET,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_WAIT,
  STATE_MODES,
  TARGET_MODES,
  WAIT_MODES,
} from "./request";
import type { Request, UsageError } from "./request";

const usageError = (flag: string, value: string, message: string): UsageError => {
  return { kind: "usage-error", flag, value, message: `${message} for --${flag}: "${value}"` };
};

const parsePositiveNumber = (flag: string, raw: string): number | UsageError => {
  const value = Number(raw);
  let result: number | UsageError = value;
  const finite = Number.isFinite(value);
  const positive = value > 0;
  if (!finite || !positive) {
    result = usageError(flag, raw, "expected a positive number");
  }
  return result;
};

const parseNonNegativeNumber = (flag: string, raw: string): number | UsageError => {
  const value = Number(raw);
  let result: number | UsageError = value;
  const finite = Number.isFinite(value);
  const nonNegative = value >= 0;
  if (!finite || !nonNegative) {
    result = usageError(flag, raw, "expected a non-negative number");
  }
  return result;
};

const parseEnum = <T extends string>(flag: string, raw: string, allowed: readonly T[]): T | UsageError => {
  let result: T | UsageError = usageError(flag, raw, `expected one of ${allowed.join(", ")}`);
  if ((allowed as readonly string[]).includes(raw)) {
    result = raw as T;
  }
  return result;
};

const isUsageError = (value: unknown): value is UsageError => {
  return typeof value === "object" && value !== null && (value as { kind?: string }).kind === "usage-error";
};

export const parse = (argv: string[]): Request | UsageError => {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      selector: { type: "string", multiple: true },
      target: { type: "string", default: DEFAULT_TARGET },
      state: { type: "string" },
      rule: { type: "string" },
      threshold: { type: "string" },
      cookies: { type: "string" },
      script: { type: "string" },
      wait: { type: "string", default: DEFAULT_WAIT },
      delay: { type: "string", default: String(DEFAULT_DELAY_MS) },
      timeout: { type: "string", default: String(DEFAULT_TIMEOUT_MS) },
      "element-timeout": { type: "string", default: String(DEFAULT_ELEMENT_TIMEOUT_MS) },
      url: { type: "string", multiple: true },
      scale: { type: "string", default: String(DEFAULT_SCALE) },
      shot: { type: "string" },
      headed: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: false,
  });

  const target = parseEnum("target", values.target as string, TARGET_MODES);
  let state: Request["state"] | UsageError = undefined;
  if (values.state !== undefined) {
    state = parseEnum("state", values.state as string, STATE_MODES);
  }
  const wait = parseEnum("wait", values.wait as string, WAIT_MODES);
  let threshold: number | UsageError | undefined = undefined;
  if (values.threshold !== undefined) {
    threshold = parsePositiveNumber("threshold", values.threshold as string);
  }
  const delay = parseNonNegativeNumber("delay", values.delay as string);
  const timeout = parsePositiveNumber("timeout", values.timeout as string);
  const elementTimeout = parsePositiveNumber("element-timeout", values["element-timeout"] as string);
  const scale = parsePositiveNumber("scale", values.scale as string);

  const errors = [target, state, wait, threshold, delay, timeout, elementTimeout, scale].filter(isUsageError);

  const urls: string[] = [];
  if (positionals[0]) {
    urls.push(positionals[0]);
  }
  const urlFlags = (values.url as string[] | undefined) || [];
  for (const flagged of urlFlags) {
    urls.push(flagged);
  }

  let outcome: Request | UsageError;
  if (errors.length > 0) {
    outcome = errors[0];
  } else {
    outcome = {
      urls: urls,
      selectors: (values.selector as string[] | undefined) || [],
      target: target as Request["target"],
      state: state as Request["state"],
      rule: values.rule,
      threshold: threshold as number | undefined,
      cookies: values.cookies,
      script: values.script,
      wait: wait as Request["wait"],
      delay: delay as number,
      timeout: timeout as number,
      elementTimeout: elementTimeout as number,
      scale: scale as number,
      shot: values.shot,
      headed: values.headed as boolean,
      help: values.help as boolean,
    };
  }
  return outcome;
};
