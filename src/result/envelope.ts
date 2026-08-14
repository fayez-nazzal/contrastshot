import type { Status } from "./exit-codes";
import { statusToExitCode } from "./exit-codes";

export type Reason = {
  code: string;
  message: string;
  subject: string | null;
};

export type Provenance = {
  argv: string[];
  startedAt: string;
  durationMs: number;
  browser: string | null;
  viewport: { width: number; height: number } | null;
  deviceScaleFactor: number | null;
  platform: string;
};

export type Artifact = {
  kind: string;
  path: string;
  bytes: number;
  sha256: string;
};

export type Envelope = {
  tool: string;
  version: string;
  schema: 1;
  status: Status;
  exitCode: number;
  reason: Reason | null;
  provenance: Provenance;
  artifacts: Artifact[];
  result: unknown;
};

export type BuildEnvelopeInput = {
  tool: string;
  version: string;
  status: Status;
  reason: Reason | null;
  provenance: Provenance;
  artifacts: Artifact[];
  result: unknown;
};

export const buildEnvelope = (input: BuildEnvelopeInput): Envelope => {
  return {
    tool: input.tool,
    version: input.version,
    schema: 1,
    status: input.status,
    exitCode: statusToExitCode(input.status),
    reason: input.reason,
    provenance: input.provenance,
    artifacts: input.artifacts,
    result: input.result,
  };
};
