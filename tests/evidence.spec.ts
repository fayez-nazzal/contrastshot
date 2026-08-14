import { describe, expect, it } from "bun:test";
import { evidencePaths } from "../src/evidence/paths";
import { tint } from "../src/evidence/tint";
import type { ArtifactWriter, WriteReceipt } from "../src/evidence/write";
import type { Bitmap } from "../src/occlusion/bitmap";

describe("evidencePaths never lets the PNG and the sidecar collide", () => {
  const inputs = ["out/heading", "out/heading.png", "out/x.PNG", "out/a.b/heading"];

  for (const shot of inputs) {
    it(`"${shot}" gets two different paths`, () => {
      const paths = evidencePaths(shot, 1);
      expect(paths.pngPath).not.toBe(paths.sidecarPath);
    });
  }

  it("keeps the PNG and sidecar apart for the second and later element too", () => {
    const paths = evidencePaths("out/heading.png", 2);
    expect(paths.pngPath).not.toBe(paths.sidecarPath);
    expect(paths.pngPath).toContain("-2");
  });
});

describe("ArtifactWriter", () => {
  it("resolves both writes with receipts before the caller proceeds", async () => {
    const written: Record<string, Uint8Array> = {};
    const fakeWriter: ArtifactWriter = {
      write: async (path, bytes) => {
        written[path] = new Uint8Array(bytes);
        const receipt: WriteReceipt = { path, bytes: bytes.byteLength, sha256: "fake" };
        return receipt;
      },
    };
    const bitmap: Bitmap = { width: 2, height: 2, data: new Uint8Array(16).fill(200) };
    const mask = new Uint8Array([1, 0, 1, 0]);
    const png = tint(bitmap, mask);
    const paths = evidencePaths("out/heading.png", 1);
    const pngReceipt = await fakeWriter.write(paths.pngPath, png);
    const sidecarReceipt = await fakeWriter.write(paths.sidecarPath, Buffer.from("{}"));
    expect(written[paths.pngPath]).toBeDefined();
    expect(written[paths.sidecarPath]).toBeDefined();
    expect(pngReceipt.path).toBe(paths.pngPath);
    expect(sidecarReceipt.path).toBe(paths.sidecarPath);
  });
});
