export type EvidencePaths = {
  pngPath: string;
  sidecarPath: string;
};

export const stripPngExtension = (shot: string): string => {
  let base = shot;
  if (/\.png$/i.test(shot)) {
    base = shot.slice(0, -4);
  }
  return base;
};

export const evidencePaths = (shot: string, index: number): EvidencePaths => {
  const base = stripPngExtension(shot);
  let suffix = "";
  if (index > 1) {
    suffix = `-${index}`;
  }
  return {
    pngPath: `${base}${suffix}.png`,
    sidecarPath: `${base}${suffix}.json`,
  };
};
