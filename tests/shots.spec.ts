import { describe, expect, it } from "bun:test";
import { writeShots } from "../src/evidence/shots";
import type { ArtifactWriter, WriteReceipt } from "../src/evidence/write";
import type { Bitmap } from "../src/occlusion/bitmap";

const fakeWriter = (): ArtifactWriter => {
  return {
    write: async (path, bytes) => {
      const receipt: WriteReceipt = { path, bytes: bytes.byteLength, sha256: `sha-${path}` };
      return receipt;
    },
  };
};

const bitmap: Bitmap = { width: 2, height: 2, data: new Uint8Array(16).fill(200) };
const mask = new Uint8Array([1, 0, 1, 0]);

describe("writeShots", () => {
  it("reports one artifact per written PNG plus the sidecar", async () => {
    const subjects = [
      { measured: true, visibleShot: bitmap, mask },
      { measured: true, visibleShot: bitmap, mask },
    ];
    const reports = [{}, {}];
    const artifacts = await writeShots(fakeWriter(), "/out/heading.png", subjects, reports);
    expect(artifacts).toHaveLength(3);
    expect(artifacts.map((entry) => { return entry.path; })).toEqual(["/out/heading.png", "/out/heading-2.png", "/out/heading.json"]);
    expect(artifacts[0].kind).toBe("shot");
    expect(artifacts[2].kind).toBe("sidecar");
    expect(artifacts[0].sha256).toBe("sha-/out/heading.png");
    expect(artifacts[0].bytes).toBeGreaterThan(0);
  });

  it("skips unmeasured elements and still writes the sidecar", async () => {
    const subjects = [{ measured: false, visibleShot: null, mask: null }];
    const reports = [{}];
    const artifacts = await writeShots(fakeWriter(), "/out/heading.png", subjects, reports);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0].kind).toBe("sidecar");
  });

  it("records the PNG path on the matching report", async () => {
    const subjects = [{ measured: true, visibleShot: bitmap, mask }];
    const reports: Array<{ shot?: string }> = [{}];
    await writeShots(fakeWriter(), "/out/heading.png", subjects, reports);
    expect(reports[0].shot).toBe("/out/heading.png");
  });
});
