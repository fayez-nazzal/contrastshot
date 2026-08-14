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
