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

export type RgbaLayer = {
  r: number;
  g: number;
  b: number;
  a: number;
};

export const compositeLayers = (layers: RgbaLayer[]): Rgb => {
  let composed: Rgb = { r: 255, g: 255, b: 255 };
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index];
    composed = {
      r: layer.r * layer.a + composed.r * (1 - layer.a),
      g: layer.g * layer.a + composed.g * (1 - layer.a),
      b: layer.b * layer.a + composed.b * (1 - layer.a),
    };
  }
  return composed;
};

export const compositeOver = (foreground: RgbaLayer, background: Rgb): Rgb => {
  return {
    r: foreground.r * foreground.a + background.r * (1 - foreground.a),
    g: foreground.g * foreground.a + background.g * (1 - foreground.a),
    b: foreground.b * foreground.a + background.b * (1 - foreground.a),
  };
};

export const hexToRgb = (hex: string): Rgb => {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
};
