import type { Envelope } from "./envelope";

export type Rendered = {
  stdout: string;
  stderr: string;
};

const describeStatus = (envelope: Envelope): string => {
  let line = `contrastshot: ${envelope.status}`;
  if (envelope.reason) {
    line = `contrastshot: ${envelope.reason.message}`;
  }
  return line;
};

export const render = (envelope: Envelope): Rendered => {
  return {
    stdout: JSON.stringify(envelope, null, 2),
    stderr: describeStatus(envelope),
  };
};
