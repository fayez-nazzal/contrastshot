import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { run, runBatch } from "../src/measurement/run";
import type { ElementProbe, LocateOutcome, MeasureOptions, OpenOutcome, ProbeElement } from "../src/measurement/probe";
import type { Bitmap } from "../src/occlusion/bitmap";
import { hexToRgb } from "../src/contrast/color";

const solidBitmap = (width: number, height: number, hex: string): Bitmap => {
  const color = hexToRgb(hex);
  const data = new Uint8Array(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    data[index * 4] = color.r;
    data[index * 4 + 1] = color.g;
    data[index * 4 + 2] = color.b;
    data[index * 4 + 3] = 255;
  }
  return { width, height, data };
};

const paintRect = (bitmap: Bitmap, x0: number, y0: number, w: number, h: number, hex: string) => {
  const color = hexToRgb(hex);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const offset = (y * bitmap.width + x) * 4;
      bitmap.data[offset] = color.r;
      bitmap.data[offset + 1] = color.g;
      bitmap.data[offset + 2] = color.b;
    }
  }
};

const baseOptions: MeasureOptions = {
  url: "http://example.test",
  selectors: [".cta"],
  target: "text",
  wait: "load",
  delay: 0,
  timeout: 1000,
  scale: 1,
  headed: false,
};

const makeFakeProbe = (overrides: Partial<ElementProbe> = {}): ElementProbe => {
  const hidden = solidBitmap(20, 20, "#ffffff");
  const visible = solidBitmap(20, 20, "#ffffff");
  paintRect(visible, 5, 5, 10, 10, "#919eba");
  return {
    open: async (): Promise<OpenOutcome> => {
      return { ok: true };
    },
    locate: async (): Promise<LocateOutcome> => {
      return { found: true, element: {} as ProbeElement };
    },
    resolveTarget: async (_element, requested) => {
      return requested;
    },
    withState: async (_element, _state, body) => {
      return await body();
    },
    shootPair: async () => {
      return { visible, hidden };
    },
    readColors: async () => {
      return { fgRaw: null, layers: [], sawImage: false, unreliable: false, reason: null };
    },
    identify: async () => {
      return { outerHtml: "<a>cta</a>", role: "a", name: "cta", box: { x: 0, y: 0, width: 10, height: 10 }, finalUrl: "http://example.test" };
    },
    detectLoginForm: async () => {
      return false;
    },
    close: async () => {},
    ...overrides,
  };
};

describe("run", () => {
  it("drives a full measurement end to end with no browser", async () => {
    const probe = makeFakeProbe();
    const result = await run(probe, baseOptions);
    expect(result.status).toBe("measured");
    expect(result.elements).toHaveLength(1);
    expect(result.elements[0].status).toBe("measured");
    expect(result.elements[0].pixel!.dominantFg).toBe("#919eba");
  });
});

describe("withState release", () => {
  it("releases when the body throws", async () => {
    let released = false;
    const probe = makeFakeProbe({
      withState: async (_element, _state, body) => {
        let result: unknown;
        try {
          result = await body();
        } finally {
          released = true;
        }
        return result;
      },
      shootPair: async () => {
        throw new Error("boom");
      },
    });
    await expect(run(probe, baseOptions)).rejects.toThrow("boom");
    expect(released).toBe(true);
  });

  it("releases when the body returns early", async () => {
    let released = false;
    const hidden = solidBitmap(4, 4, "#ffffff");
    const probe = makeFakeProbe({
      withState: async (_element, _state, body) => {
        let result: unknown;
        try {
          result = await body();
        } finally {
          released = true;
        }
        return result;
      },
      shootPair: async () => {
        return { visible: hidden, hidden };
      },
    });
    const result = await run(probe, baseOptions);
    expect(result.elements[0].status).toBe("no-pixels");
    expect(released).toBe(true);
  });
});

describe("structural: measurement/run.ts owns no state apply/release call", () => {
  it("never calls applyState or releaseState directly", () => {
    const source = readFileSync(new URL("../src/measurement/run.ts", import.meta.url), "utf8");
    expect(source).not.toContain("applyState(");
    expect(source).not.toContain("releaseState(");
  });
});

describe("runBatch", () => {
  it("measures every url and closes the probe once", async () => {
    let opens = 0;
    let closes = 0;
    const seen: string[] = [];
    const probe = makeFakeProbe({
      open: async (options) => {
        opens++;
        seen.push(options.url);
        return { ok: true };
      },
      close: async () => {
        closes++;
      },
    });
    const results = await runBatch(probe, baseOptions, ["http://a.test", "http://b.test"]);
    expect(results).toHaveLength(2);
    expect(results[0].url).toBe("http://a.test");
    expect(results[1].result.status).toBe("measured");
    expect(seen).toEqual(["http://a.test", "http://b.test"]);
    expect(opens).toBe(2);
    expect(closes).toBe(1);
  });
});
