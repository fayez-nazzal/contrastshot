export type Rgb = {
  r: number;
  g: number;
  b: number;
};

export const toHex = (color: Rgb): string => {
  const part = (value: number) => {
    return value.toString(16).padStart(2, "0");
  };
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
};

export const hexToRgb = (hex: string): Rgb => {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
};
