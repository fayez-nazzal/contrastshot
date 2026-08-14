import { describe, expect, it } from "bun:test";
import { parse } from "../src/invocation/parse";
import type { UsageError } from "../src/invocation/request";

const BASE_ARGS = ["http://example.test", "--selector", ".cta"];

describe("parse rejects bad values before the browser is touched", () => {
  const cases: Array<{ name: string; args: string[]; offending: string }> = [
    { name: "non-numeric threshold", args: [...BASE_ARGS, "--threshold", "abc"], offending: "abc" },
    { name: "negative threshold", args: [...BASE_ARGS, "--threshold", "-1"], offending: "-1" },
    { name: "zero scale", args: [...BASE_ARGS, "--scale", "0"], offending: "0" },
    { name: "unknown target", args: [...BASE_ARGS, "--target", "sideways"], offending: "sideways" },
    { name: "unknown state", args: [...BASE_ARGS, "--state", "wiggle"], offending: "wiggle" },
  ];

  for (const testCase of cases) {
    it(`${testCase.name} returns a usage error naming the offending value`, () => {
      const result = parse(testCase.args) as UsageError;
      expect(result.kind).toBe("usage-error");
      expect(result.value).toBe(testCase.offending);
      expect(result.message).toContain(testCase.offending);
    });
  }
});

describe("parse accepts a well-formed request", () => {
  it("returns a Request, not a UsageError", () => {
    const result = parse([...BASE_ARGS, "--threshold", "4.5"]);
    expect(result.kind).not.toBe("usage-error");
  });
});
