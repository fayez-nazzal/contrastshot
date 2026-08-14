import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createHash } from "node:crypto";

export type WriteReceipt = {
  path: string;
  bytes: number;
  sha256: string;
};

export type ArtifactWriter = {
  write: (path: string, bytes: Uint8Array | Buffer) => Promise<WriteReceipt>;
};

export const fsArtifactWriter = (): ArtifactWriter => {
  return {
    write: async (path, bytes) => {
      await mkdir(dirname(path), { recursive: true });
      await Bun.write(path, bytes);
      return {
        path,
        bytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    },
  };
};
