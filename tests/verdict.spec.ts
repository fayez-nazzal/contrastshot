import { describe, expect, it } from "bun:test";
import { trust } from "../src/verdict/trust";
import type { TrustReason, TrustSignals } from "../src/verdict/trust";
import { verdict, worstStatus } from "../src/verdict/verdict";
import { statusToExitCode } from "../src/result/exit-codes";

const BASE_SIGNALS: TrustSignals = {
  agree: true,
  maskSource: "eroded",
  stablePixels: true,
  targetAmbiguous: false,
  domUnreliableReason: null,
};

describe("trust: one case per closed reason code", () => {
  const cases: Array<{ name: TrustReason; signals: Partial<TrustSignals> }> = [
    { name: "engine-disagreement", signals: { agree: false } },
    { name: "unstable-pixels", signals: { stablePixels: false } },
    { name: "raw-mask-fallback", signals: { maskSource: "raw" } },
    { name: "ambiguous-target", signals: { targetAmbiguous: true } },
    { name: "raster-foreground", signals: { domUnreliableReason: "raster image foreground" } },
  ];

  for (const testCase of cases) {
    it(`${testCase.name} sets untrusted with that reason`, () => {
      const result = trust({ ...BASE_SIGNALS, ...testCase.signals });
      expect(result.trusted).toBe(false);
      expect(result.reason).toBe(testCase.name);
    });
  }

  it("all signals clean stays trusted with no reason", () => {
    const result = trust(BASE_SIGNALS);
    expect(result.trusted).toBe(true);
    expect(result.reason).toBeNull();
  });
});

describe("trust ruling: a crosscheck that could not run is not an untrust reason", () => {
  it("agree:null stays trusted", () => {
    const result = trust({ ...BASE_SIGNALS, agree: null });
    expect(result.trusted).toBe(true);
    expect(result.reason).toBeNull();
  });
});

describe("needsReview computed then discarded (cli.ts:186)", () => {
  const legacyExitCode = (elements: Array<{ pass: boolean; unmeasured: boolean }>): number => {
    let anyFail = false;
    let anyUnmeasured = false;
    for (const element of elements) {
      if (element.unmeasured) {
        anyUnmeasured = true;
      } else if (!element.pass) {
        anyFail = true;
      }
    }
    let exitCode = 0;
    if (anyFail) {
      exitCode = 1;
    } else if (anyUnmeasured) {
      exitCode = 2;
    }
    return exitCode;
  };

  it("today's aggregation ignores engine disagreement and exits 0", () => {
    const exitCode = legacyExitCode([{ pass: true, unmeasured: false }]);
    expect(exitCode).toBe(0);
  });

  it("the new verdict pipeline exits 3 for the same disagreeing element", () => {
    const disagreeingTrust = trust({ ...BASE_SIGNALS, agree: false });
    const elementVerdict = verdict(4.6, 4.5, disagreeingTrust);
    const overallStatus = worstStatus([elementVerdict.status]);
    expect(overallStatus).toBe("untrusted");
    expect(statusToExitCode(overallStatus)).toBe(3);
  });
});
