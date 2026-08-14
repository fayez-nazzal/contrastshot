import { describe, expect, it } from "bun:test";
import { statusToExitCode } from "../src/result/exit-codes";
import type { Status } from "../src/result/exit-codes";
import { buildEnvelope } from "../src/result/envelope";
import type { Provenance } from "../src/result/envelope";
import { render } from "../src/result/render";
import { emit } from "../src/result/emit";
import { buildReport } from "../src/result/report";
import type { ElementMeasurement } from "../src/measurement/probe";

describe("statusToExitCode", () => {
  const table: Array<[Status, number]> = [
    ["pass", 0],
    ["fail", 1],
    ["usage", 2],
    ["untrusted", 3],
    ["unmeasurable", 4],
    ["auth", 5],
    ["tool", 6],
  ];
  for (const [status, code] of table) {
    it(`${status} maps to exit ${code}`, () => {
      expect(statusToExitCode(status)).toBe(code);
    });
  }
});

const provenance: Provenance = {
  argv: ["contrastshot", "http://example.test"],
  startedAt: "2026-01-01T00:00:00.000Z",
  durationMs: 12,
  browser: null,
  viewport: null,
  deviceScaleFactor: null,
  platform: "test",
};

describe("render", () => {
  it("puts exactly one JSON document on stdout and prose only on stderr", () => {
    const envelope = buildEnvelope({
      tool: "contrastshot",
      version: "0.1.0",
      status: "pass",
      reason: null,
      provenance,
      artifacts: [],
      result: { ok: true },
    });
    const rendered = render(envelope);
    const parsed = JSON.parse(rendered.stdout);
    expect(parsed.status).toBe("pass");
    expect(() => {
      JSON.parse(rendered.stderr);
    }).toThrow();
  });
});

describe("emit", () => {
  it("writes through the injected streams", () => {
    const outLines: string[] = [];
    const errLines: string[] = [];
    const envelope = buildEnvelope({
      tool: "contrastshot",
      version: "0.1.0",
      status: "fail",
      reason: { code: "below-threshold", message: "contrast below threshold", subject: ".cta" },
      provenance,
      artifacts: [],
      result: { ok: false },
    });
    emit(envelope, {
      out: (text) => {
        outLines.push(text);
      },
      err: (text) => {
        errLines.push(text);
      },
    });
    expect(outLines).toHaveLength(1);
    expect(errLines).toHaveLength(1);
    expect(errLines[0]).toContain("contrast below threshold");
  });
});

const gradientElement: ElementMeasurement = {
  selector: ".cta",
  status: "measured",
  detail: "",
  target: "text",
  pixel: { dominantFg: "#666666", dominantBg: "#ffffff", dominantRatio: 5.74, worstRatio: 2.99, sampleCount: 68593 },
  dom: { fgRaw: null, layers: [], sawImage: false, unreliable: true, reason: null },
  visibleShot: null,
  mask: null,
  maskSource: "eroded",
  element: null,
};

describe("buildReport gates the overall status on the worst ratio", () => {
  it("the gradient fixture with worst 2.99 against 4.5 fails", () => {
    const built = buildReport([gradientElement], 4.5);
    expect(built.elementReports[0].ratio).toEqual({ dominant: 5.74, worst: 2.99 });
    expect(built.elementReports[0].pass).toBe(false);
    expect(built.overallStatus).toBe("fail");
  });
});
