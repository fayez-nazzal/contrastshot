import type { Locator } from "playwright";
import type { DomCheck } from "../measurement/probe";

export const domCheck = async (locator: Locator, target: string): Promise<DomCheck> => {
  return await locator.evaluate(
    (node, mode) => {
      const parseColor = (raw: string): { r: number; g: number; b: number; a: number } | null => {
        let parsed: { r: number; g: number; b: number; a: number } | null = null;
        const match = raw.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?\)/);
        const hexMatch = raw.trim().match(/^#([0-9a-f]{6})$/i);
        if (match) {
          let alpha = 1;
          if (match[4] !== undefined) {
            alpha = parseFloat(match[4]);
          }
          parsed = {
            r: parseFloat(match[1]),
            g: parseFloat(match[2]),
            b: parseFloat(match[3]),
            a: alpha,
          };
        } else if (hexMatch) {
          parsed = {
            r: parseInt(hexMatch[1].slice(0, 2), 16),
            g: parseInt(hexMatch[1].slice(2, 4), 16),
            b: parseInt(hexMatch[1].slice(4, 6), 16),
            a: 1,
          };
        }
        return parsed;
      };
      const toHexLocal = (color: { r: number; g: number; b: number }): string => {
        const part = (value: number) => {
          return Math.round(value).toString(16).padStart(2, "0");
        };
        return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
      };
      const element = node as HTMLElement;
      const result: {
        fg: string | null;
        bg: string | null;
        ratio: number | null;
        unreliable: boolean;
        reason: string | null;
      } = { fg: null, bg: null, ratio: null, unreliable: false, reason: null };
      const style = getComputedStyle(element);
      let fgRaw = style.color;
      if ("icon" === mode) {
        let scope: Element = element;
        if ("svg" !== element.tagName.toLowerCase()) {
          const nested = element.querySelector("svg");
          if (nested) {
            scope = nested;
          }
        }
        if ("img" === scope.tagName.toLowerCase()) {
          result.unreliable = true;
          result.reason = "raster image foreground";
        }
        const shapes = scope.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse");
        let picked: string | null = null;
        for (const shape of shapes) {
          const shapeStyle = getComputedStyle(shape);
          const fillParsed = parseColor(shapeStyle.fill);
          const strokeParsed = parseColor(shapeStyle.stroke);
          if (fillParsed && fillParsed.a > 0) {
            picked = shapeStyle.fill;
          } else if (strokeParsed && strokeParsed.a > 0) {
            picked = shapeStyle.stroke;
          }
          if (picked) {
            break;
          }
        }
        if (!picked) {
          const scopeStyle = getComputedStyle(scope);
          const sprite = scope.querySelector("use");
          const rootFill = parseColor(scopeStyle.fill);
          if (sprite) {
            picked = scopeStyle.color;
            const href = sprite.getAttribute("href") || sprite.getAttribute("xlink:href");
            if (href && href.startsWith("#")) {
              const symbol = document.querySelector(href);
              if (symbol) {
                const symbolShapes = symbol.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse");
                for (const shape of symbolShapes) {
                  const declared = shape.getAttribute("fill");
                  if (declared && "none" !== declared && "currentcolor" !== declared.toLowerCase()) {
                    const declaredParsed = parseColor(declared);
                    if (declaredParsed && declaredParsed.a > 0) {
                      picked = declared;
                      break;
                    }
                  }
                }
              }
            }
          } else if (rootFill && rootFill.a > 0) {
            picked = scopeStyle.fill;
          } else {
            picked = scopeStyle.color;
          }
        }
        fgRaw = picked;
      } else if ("border" === mode) {
        fgRaw = style.borderTopColor;
      }
      const fgParsed = parseColor(fgRaw);
      if (!fgParsed) {
        result.unreliable = true;
        result.reason = `unparseable foreground ${fgRaw}`;
        return result;
      }
      const layers: Array<{ r: number; g: number; b: number; a: number }> = [];
      let cursor: HTMLElement | null = element;
      let sawImage = false;
      let opaque = false;
      while (cursor && !opaque) {
        const cursorStyle = getComputedStyle(cursor);
        if ("none" !== cursorStyle.backgroundImage) {
          sawImage = true;
        }
        const bg = parseColor(cursorStyle.backgroundColor);
        if (bg && bg.a > 0) {
          layers.push(bg);
          if (1 === bg.a) {
            opaque = true;
          }
        }
        cursor = cursor.parentElement;
      }
      let composed = { r: 255, g: 255, b: 255 };
      for (let index = layers.length - 1; index >= 0; index--) {
        const layer = layers[index];
        composed = {
          r: layer.r * layer.a + composed.r * (1 - layer.a),
          g: layer.g * layer.a + composed.g * (1 - layer.a),
          b: layer.b * layer.a + composed.b * (1 - layer.a),
        };
      }
      if (sawImage) {
        result.unreliable = true;
        result.reason = "background-image in ancestor chain";
      }
      const luminance = (color: { r: number; g: number; b: number }): number => {
        const linear = (value: number) => {
          const scaled = value / 255;
          let channel: number;
          if (scaled <= 0.04045) {
            channel = scaled / 12.92;
          } else {
            channel = Math.pow((scaled + 0.055) / 1.055, 2.4);
          }
          return channel;
        };
        return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
      };
      const fgOnBg = {
        r: fgParsed.r * fgParsed.a + composed.r * (1 - fgParsed.a),
        g: fgParsed.g * fgParsed.a + composed.g * (1 - fgParsed.a),
        b: fgParsed.b * fgParsed.a + composed.b * (1 - fgParsed.a),
      };
      const lumFg = luminance(fgOnBg);
      const lumBg = luminance(composed);
      const lighter = Math.max(lumFg, lumBg);
      const darker = Math.min(lumFg, lumBg);
      result.fg = toHexLocal(fgOnBg);
      result.bg = toHexLocal(composed);
      result.ratio = (lighter + 0.05) / (darker + 0.05);
      return result;
    },
    target,
  );
};
