import type { Trust } from "./trust";
import type { Status } from "../result/exit-codes";

export type Verdict = {
  pass: boolean;
  trusted: boolean;
  reason: Trust["reason"];
  status: Status;
};

export type MeasuredRatio = {
  dominant: number;
  worst: number;
};

export const verdict = (ratio: MeasuredRatio, threshold: number, elementTrust: Trust): Verdict => {
  const pass = ratio.dominant >= threshold && ratio.worst >= threshold;
  let status: Status = "fail";
  if (!elementTrust.trusted) {
    status = "untrusted";
  } else if (pass) {
    status = "pass";
  }
  return { pass, trusted: elementTrust.trusted, reason: elementTrust.reason, status };
};

const STATUS_RANK: Record<Status, number> = {
  tool: 6,
  auth: 5,
  unmeasurable: 4,
  untrusted: 3,
  fail: 1,
  pass: 0,
};

export const worstStatus = (statuses: Status[]): Status => {
  let worst: Status = "pass";
  for (const status of statuses) {
    if (STATUS_RANK[status] > STATUS_RANK[worst]) {
      worst = status;
    }
  }
  return worst;
};
