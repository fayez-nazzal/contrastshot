import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url);

const walk = (dir: URL): string[] => {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const entryUrl = new URL(name, dir);
    if (statSync(entryUrl).isDirectory()) {
      files.push(...walk(new URL(`${name}/`, dir)));
    } else {
      files.push(entryUrl.pathname);
    }
  }
  return files;
};

describe("--bg and dominantColor are gone", () => {
  it("no source file mentions bgOverride, dominantColor or bgSelector", () => {
    const offenders: string[] = [];
    for (const path of walk(SRC)) {
      const source = readFileSync(path, "utf8");
      if (source.includes("bgOverride") || source.includes("dominantColor") || source.includes("bgSelector") || source.includes("sampleBackdrop")) {
        offenders.push(path);
      }
    }
    expect(offenders).toEqual([]);
  });
});
