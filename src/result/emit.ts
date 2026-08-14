import type { Envelope } from "./envelope";
import { render } from "./render";

export type Streams = {
  out: (text: string) => void;
  err: (text: string) => void;
};

export const emit = (envelope: Envelope, streams: Streams) => {
  const rendered = render(envelope);
  streams.out(rendered.stdout);
  streams.err(rendered.stderr);
};
