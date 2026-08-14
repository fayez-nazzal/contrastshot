export type Status = "pass" | "fail" | "usage" | "untrusted" | "unmeasurable" | "auth" | "tool";

const EXIT_CODES: Record<Status, number> = {
  pass: 0,
  fail: 1,
  usage: 2,
  untrusted: 3,
  unmeasurable: 4,
  auth: 5,
  tool: 6,
};

export const statusToExitCode = (status: Status): number => {
  return EXIT_CODES[status];
};
