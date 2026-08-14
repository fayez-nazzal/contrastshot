import type { Bitmap } from "../occlusion/bitmap";
import type { Artifact } from "../result/envelope";
import { evidencePaths } from "./paths";
import { tint } from "./tint";
import type { ArtifactWriter, WriteReceipt } from "./write";

export type ShotSubject = {
  measured: boolean;
  visibleShot: Bitmap | null;
  mask: Uint8Array | null;
};

export type ShotReport = {
  shot?: string;
};

const toArtifact = (kind: string, receipt: WriteReceipt): Artifact => {
  return {
    kind,
    path: receipt.path,
    bytes: receipt.bytes,
    sha256: receipt.sha256,
  };
};

export const writeShots = async (writer: ArtifactWriter, basePath: string, subjects: ShotSubject[], reports: ShotReport[]): Promise<Artifact[]> => {
  const artifacts: Artifact[] = [];
  for (let position = 0; position < subjects.length; position++) {
    const subject = subjects[position];
    if (subject.measured && subject.visibleShot && subject.mask) {
      const paths = evidencePaths(basePath, position + 1);
      const receipt = await writer.write(paths.pngPath, tint(subject.visibleShot, subject.mask));
      reports[position].shot = paths.pngPath;
      artifacts.push(toArtifact("shot", receipt));
    }
  }
  const sidecarPath = evidencePaths(basePath, 1).sidecarPath;
  const sidecarReceipt = await writer.write(sidecarPath, Buffer.from(JSON.stringify(reports, null, 2)));
  artifacts.push(toArtifact("sidecar", sidecarReceipt));
  return artifacts;
};
