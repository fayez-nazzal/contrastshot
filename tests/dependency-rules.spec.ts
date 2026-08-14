import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url);

const importsIn = (path: string): string[] => {
  const source = readFileSync(new URL(path, SRC), "utf8");
  const matches = source.matchAll(/from\s+"([^"]+)"/g);
  const specifiers: string[] = [];
  for (const match of matches) {
    specifiers.push(match[1]);
  }
  return specifiers;
};

const filesUnder = (folder: string): string[] => {
  return readdirSync(new URL(folder, SRC)).map((name) => {
    return `${folder}/${name}`;
  });
};

describe("dependency rules", () => {
  it("page/ imports nothing from contrast/ or verdict/", () => {
    for (const file of filesUnder("page")) {
      const offenders = importsIn(file).filter((specifier) => {
        return specifier.includes("/contrast/") || specifier.includes("/verdict/");
      });
      expect(offenders).toEqual([]);
    }
  });

  it("contrast/, occlusion/, invocation/ and result/render.ts import nothing from page/ or node:fs", () => {
    const files = [...filesUnder("contrast"), ...filesUnder("occlusion"), ...filesUnder("invocation"), "result/render.ts"];
    for (const file of files) {
      const offenders = importsIn(file).filter((specifier) => {
        return specifier.includes("/page/") || specifier === "node:fs" || specifier === "node:fs/promises";
      });
      expect(offenders).toEqual([]);
    }
  });
});
