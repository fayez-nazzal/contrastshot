import { expect, test } from "bun:test";
import { VERSION, HELP } from "../src/cli.ts";
import packageJson from "../package.json";

test("VERSION comes from package.json", () => {
  expect(VERSION).toBe(packageJson.version);
});

test("the help banner shows the package version", () => {
  expect(HELP).toContain(`contrastshot ${packageJson.version} `);
});
