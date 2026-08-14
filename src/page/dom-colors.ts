import type { Locator } from "playwright";
import type { RawDomColors } from "../measurement/probe";

export const domColors = async (locator: Locator, target: string): Promise<RawDomColors> => {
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
      const element = node as HTMLElement;
      const result: RawDomColors = { fgRaw: null, layers: [], sawImage: false, unreliable: false, reason: null };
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
        fgRaw = picked || "";
      } else if ("border" === mode) {
        fgRaw = style.borderTopColor;
      }
      const fgParsed = parseColor(fgRaw);
      if (!fgParsed) {
        result.unreliable = true;
        result.reason = `unparseable foreground ${fgRaw}`;
        return result;
      }
      result.fgRaw = fgParsed;
      let cursor: HTMLElement | null = element;
      let opaque = false;
      while (cursor && !opaque) {
        const cursorStyle = getComputedStyle(cursor);
        if ("none" !== cursorStyle.backgroundImage) {
          result.sawImage = true;
        }
        const bg = parseColor(cursorStyle.backgroundColor);
        if (bg && bg.a > 0) {
          result.layers.push(bg);
          if (1 === bg.a) {
            opaque = true;
          }
        }
        cursor = cursor.parentElement;
      }
      if (result.sawImage) {
        result.unreliable = true;
        result.reason = "background-image in ancestor chain";
      }
      return result;
    },
    target,
  );
};
