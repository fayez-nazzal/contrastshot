import { describe, expect, it } from "bun:test";
import { run } from "../src/measurement/run";
import { chromiumProbe } from "../src/page/chromium-probe";
import { crossCheck, trust } from "../src/verdict/trust";

const fixtureUrl = (name: string): string => {
  return new URL(`../tests/fixtures/${name}`, import.meta.url).href;
};

const measureOne = async (fixture: string, selector: string, target = "auto", state?: string) => {
  const result = await run(chromiumProbe(), {
    url: fixtureUrl(fixture),
    selectors: [selector],
    target,
    state,
    wait: "load",
    delay: 0,
    timeout: 10000,
    scale: 1,
    headed: false,
  });
  return result.elements[0];
};

describe("measurement pipeline against real fixture pages", () => {
  it("flat: solid black on solid white measures 21:1", async () => {
    const entry = await measureOne("flat.html", ".cta");
    expect(entry.status).toBe("measured");
    expect(entry.pixel!.dominantRatio).toBeCloseTo(21, 1);
  });

  it("gradient: worst tail is weaker than the dominant pair, both within 0.05 of hand math", async () => {
    const entry = await measureOne("gradient.html", ".cta");
    expect(entry.status).toBe("measured");
    expect(entry.pixel!.dominantRatio).toBeCloseTo(5.75, 1);
    expect(entry.pixel!.worstRatio).toBeCloseTo(2.99, 1);
    expect(entry.pixel!.worstRatio).toBeLessThan(entry.pixel!.dominantRatio);
  });

  it("image backdrop: pixel ratio matches hand math and the DOM crosscheck disables without untrusting", async () => {
    const entry = await measureOne("image-backdrop.html", ".cta");
    expect(entry.status).toBe("measured");
    expect(entry.pixel!.dominantRatio).toBeCloseTo(11.72, 1);
    const { engineDom, agree } = crossCheck(entry.pixel!, entry.dom!);
    expect(engineDom).toBeNull();
    expect(agree).toBeNull();
    const elementTrust = trust({
      agree,
      maskSource: entry.maskSource || "eroded",
      stablePixels: true,
      targetAmbiguous: false,
      domUnreliableReason: entry.dom!.reason,
    });
    expect(elementTrust.trusted).toBe(true);
  });

  it("1px border: target=border measures the focus-ring-style border color", async () => {
    const entry = await measureOne("border.html", ".cta", "border");
    expect(entry.status).toBe("measured");
    expect(entry.pixel!.dominantRatio).toBeCloseTo(4.54, 1);
  });

  it("hover: --state hover reaches the hover color, not the resting color", async () => {
    const entry = await measureOne("hover.html", ".cta", "text", "hover");
    expect(entry.status).toBe("measured");
    expect(entry.pixel!.dominantRatio).toBeCloseTo(15.91, 1);
  });
});
