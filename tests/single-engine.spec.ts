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

const countOccurrences = (needle: string): number => {
  let total = 0;
  for (const path of walk(SRC)) {
    const source = readFileSync(path, "utf8");
    const matches = source.split(needle).length - 1;
    total += matches;
  }
  return total;
};

describe("single contrast engine", () => {
  it("the 0.2126 luminance coefficient appears exactly once in src", () => {
    expect(countOccurrences("0.2126")).toBe(1);
  });

  it("the +0.05 contrast ratio expression appears exactly once in src", () => {
    expect(countOccurrences("+ 0.05) / (")).toBe(1);
  });

  it("toHex is defined exactly once in src", () => {
    expect(countOccurrences("export const toHex")).toBe(1);
  });
});
