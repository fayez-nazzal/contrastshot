export type Rgb = {
  r: number;
  g: number;
  b: number;
};

const channelToLinear = (value: number): number => {
  const scaled = value / 255;
  let result: number;
  if (scaled <= 0.04045) {
    result = scaled / 12.92;
  } else {
    result = Math.pow((scaled + 0.055) / 1.055, 2.4);
  }
  return result;
};

export const relativeLuminance = (color: Rgb): number => {
  const red = channelToLinear(color.r);
  const green = channelToLinear(color.g);
  const blue = channelToLinear(color.b);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

export const contrastRatio = (a: Rgb, b: Rgb): number => {
  const luminanceA = relativeLuminance(a);
  const luminanceB = relativeLuminance(b);
  const lighter = Math.max(luminanceA, luminanceB);
  const darker = Math.min(luminanceA, luminanceB);
  return (lighter + 0.05) / (darker + 0.05);
};

export const toHex = (color: Rgb): string => {
  const part = (value: number) => {
    return value.toString(16).padStart(2, "0");
  };
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
};

const NON_TEXT_RULE_MARKERS = ["graphical-object", "non-text", "icon", "ui-component", "focus-indicator", "3-1"];
const LARGE_TEXT_RULE_MARKERS = ["large-text", "largetext"];

export const thresholdForRule = (rule: string | undefined): number => {
  let threshold = 4.5;
  if (rule) {
    const normalized = rule.toLowerCase();
    const nonText = NON_TEXT_RULE_MARKERS.some((marker) => {
      return normalized.includes(marker);
    });
    const largeText = LARGE_TEXT_RULE_MARKERS.some((marker) => {
      return normalized.includes(marker);
    });
    if (nonText || largeText) {
      threshold = 3;
    }
  }
  return threshold;
};
