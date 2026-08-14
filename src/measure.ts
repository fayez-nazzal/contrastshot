import { PNG } from "pngjs";
import { chromium } from "playwright";
import type { Browser, Locator, Page } from "playwright";
import { diffMask, dominantColor, erodeMask, hexToRgb, measurePairs, pickMask } from "./diff";
import type { Bitmap, PairMeasurement } from "./diff";
import { contrastRatio, toHex } from "./wcag";
import type { Rgb } from "./wcag";

export type MeasureOptions = {
  url: string;
  selectors: string[];
  bgSelector?: string;
  target: string;
  state?: string;
  cookies?: string;
  script?: string;
  wait: string;
  delay: number;
  timeout: number;
  scale: number;
  headed: boolean;
};

export type ElementIdentity = {
  outerHtml: string;
  role: string | null;
  name: string | null;
  box: { x: number; y: number; width: number; height: number } | null;
  finalUrl: string;
};

export type DomCheck = {
  fg: string | null;
  bg: string | null;
  ratio: number | null;
  unreliable: boolean;
  reason: string | null;
};

export type ElementMeasurement = {
  selector: string;
  status: "measured" | "not-found" | "no-pixels";
  detail: string;
  target: string;
  pixel: PairMeasurement | null;
  dom: DomCheck | null;
  visibleShot: Bitmap | null;
  mask: Uint8Array | null;
  element: ElementIdentity | null;
};

export type MeasureResult = {
  status: "measured" | "not-found" | "auth-rejected" | "no-pixels";
  detail: string;
  elements: ElementMeasurement[];
};

const FREEZE_STYLE = `*, *::before, *::after {
  animation-duration: 0.001s !important;
  animation-delay: 0s !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0.001s !important;
  transition-delay: 0s !important;
  caret-color: transparent !important;
}`;

const launchBrowser = async (headed: boolean): Promise<Browser> => {
  let browser: Browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: !headed });
  } catch {
    browser = await chromium.launch({ headless: !headed });
  }
  return browser;
};

const decodeShot = (buffer: Buffer): Bitmap => {
  const png = PNG.sync.read(buffer);
  return {
    width: png.width,
    height: png.height,
    data: new Uint8Array(png.data),
  };
};

const settleFrames = async (page: Page) => {
  await page.evaluate(() => {
    return new Promise((resolveFrame) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolveFrame);
      });
    });
  });
};

const STABLE_ATTEMPTS = 12;
const STABLE_INTERVAL_MS = 150;

const stableShot = async (page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<Buffer> => {
  let previous: Buffer | null = null;
  let shot: Buffer = await page.screenshot({ clip });
  for (let attempt = 0; attempt < STABLE_ATTEMPTS; attempt++) {
    previous = shot;
    await Bun.sleep(STABLE_INTERVAL_MS);
    shot = await page.screenshot({ clip });
    if (shot.equals(previous)) {
      break;
    }
  }
  return shot;
};

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (page: Page) => Promise<void>;

const runScript = async (page: Page, script: string) => {
  let code = script;
  const file = Bun.file(script);
  const exists = await file.exists();
  if (exists) {
    code = await file.text();
  }
  const run = new AsyncFunction("page", code);
  await run(page);
};

const detectTarget = async (locator: Locator, requested: string): Promise<string> => {
  let target = requested;
  if (requested === "auto") {
    target = await locator.evaluate((node) => {
      const element = node as HTMLElement;
      const tag = element.tagName.toLowerCase();
      const graphic = "svg" === tag || "img" === tag;
      const holdsGraphic = element.querySelector("svg, img") !== null;
      const text = (element.innerText || "").trim();
      let detected = "text";
      if (graphic) {
        detected = "icon";
      } else if (holdsGraphic && text.length === 0) {
        detected = "icon";
      }
      return detected;
    });
  }
  return target;
};

const applyTransparency = async (locator: Locator, target: string) => {
  await locator.evaluate(
    (node, mode) => {
      const element = node as HTMLElement;
      const stash: Array<{ node: HTMLElement; prop: string; value: string; priority: string }> = [];
      const setTransparent = (target: HTMLElement, prop: string) => {
        stash.push({
          node: target,
          prop,
          value: target.style.getPropertyValue(prop),
          priority: target.style.getPropertyPriority(prop),
        });
        target.style.setProperty(prop, "transparent", "important");
      };
      if ("icon" === mode) {
        stash.push({
          node: element,
          prop: "visibility",
          value: element.style.getPropertyValue("visibility"),
          priority: element.style.getPropertyPriority("visibility"),
        });
        element.style.setProperty("visibility", "hidden", "important");
      } else if ("border" === mode) {
        setTransparent(element, "border-color");
        setTransparent(element, "outline-color");
        stash.push({
          node: element,
          prop: "box-shadow",
          value: element.style.getPropertyValue("box-shadow"),
          priority: element.style.getPropertyPriority("box-shadow"),
        });
        element.style.setProperty("box-shadow", "none", "important");
      } else {
        const nodes: HTMLElement[] = [element];
        element.querySelectorAll("*").forEach((child) => {
          nodes.push(child as HTMLElement);
        });
        for (const target of nodes) {
          setTransparent(target, "color");
          setTransparent(target, "-webkit-text-fill-color");
        }
      }
      (window as unknown as { __contrastshotStash: unknown }).__contrastshotStash = stash;
    },
    target,
  );
};

const restoreTransparency = async (page: Page) => {
  await page.evaluate(() => {
    const holder = window as unknown as {
      __contrastshotStash?: Array<{ node: HTMLElement; prop: string; value: string; priority: string }>;
    };
    const stash = holder.__contrastshotStash;
    if (stash) {
      for (const entry of stash) {
        if (entry.value) {
          entry.node.style.setProperty(entry.prop, entry.value, entry.priority);
        } else {
          entry.node.style.removeProperty(entry.prop);
        }
      }
    }
    delete holder.__contrastshotStash;
  });
};

const domCheck = async (locator: Locator, target: string): Promise<DomCheck> => {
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

const applyState = async (page: Page, locator: Locator, state: string | undefined) => {
  if ("hover" === state) {
    await locator.hover();
  } else if ("focus" === state) {
    await locator.focus();
  } else if ("active" === state) {
    const pressBox = await locator.boundingBox();
    if (pressBox) {
      await page.mouse.move(pressBox.x + pressBox.width / 2, pressBox.y + pressBox.height / 2);
      await page.mouse.down();
    }
  }
};

const releaseState = async (page: Page, locator: Locator, state: string | undefined) => {
  if ("active" === state) {
    await page.mouse.up().catch(() => {});
  }
  if ("hover" === state || "active" === state) {
    await page.mouse.move(0, 0).catch(() => {});
  }
  if ("focus" === state) {
    await locator.evaluate((node) => {
      (node as HTMLElement).blur();
    }).catch(() => {});
  }
};

const measureElement = async (page: Page, selector: string, options: MeasureOptions): Promise<ElementMeasurement> => {
  const result: ElementMeasurement = {
    selector,
    status: "not-found",
    detail: "",
    target: options.target,
    pixel: null,
    dom: null,
    visibleShot: null,
    mask: null,
    element: null,
  };
  const locator = page.locator(selector).first();
  let found = true;
  try {
    await locator.waitFor({ state: "visible", timeout: 10000 });
  } catch {
    found = false;
  }
  if (!found) {
    result.detail = `no visible element for selector after 10s at ${page.url()}`;
    return result;
  }
  await locator.scrollIntoViewIfNeeded();
  await applyState(page, locator, options.state);
  await settleFrames(page);
  const box = await locator.boundingBox();
  if (!box) {
    result.detail = "element has no bounding box";
    return result;
  }
  const viewport = page.viewportSize() as { width: number; height: number };
  const pad = 8;
  const clip = {
    x: Math.max(0, box.x - pad),
    y: Math.max(0, box.y - pad),
    width: Math.min(box.width + pad * 2, viewport.width - Math.max(0, box.x - pad)),
    height: Math.min(box.height + pad * 2, viewport.height - Math.max(0, box.y - pad)),
  };
  const target = await detectTarget(locator, options.target);
  result.target = target;
  const visibleBuffer = await stableShot(page, clip);
  await applyTransparency(locator, target);
  await settleFrames(page);
  const hiddenBuffer = await stableShot(page, clip);
  await restoreTransparency(page);
  const visible = decodeShot(visibleBuffer);
  const hidden = decodeShot(hiddenBuffer);
  const rawMask = diffMask(visible, hidden);
  const eroded = erodeMask(rawMask, visible.width, visible.height);
  const mask = pickMask(rawMask, eroded);
  let bgOverride: Rgb | undefined;
  if (options.bgSelector) {
    const bgLocator = page.locator(options.bgSelector).first();
    const bgBox = await bgLocator.boundingBox();
    if (bgBox) {
      const bgClip = {
        x: Math.max(0, bgBox.x),
        y: Math.max(0, bgBox.y),
        width: Math.min(bgBox.width, viewport.width),
        height: Math.min(bgBox.height, viewport.height),
      };
      const bgBuffer = await page.screenshot({ clip: bgClip });
      bgOverride = dominantColor(decodeShot(bgBuffer));
    }
  }
  const pixel = measurePairs(visible, hidden, mask, bgOverride);
  if (!pixel) {
    result.status = "no-pixels";
    result.detail = "occlusion diff produced zero foreground pixels";
    await releaseState(page, locator, options.state);
    return result;
  }
  const dom = await domCheck(locator, target);
  const identity = await locator.evaluate((node) => {
    const element = node as HTMLElement;
    const rect = element.getBoundingClientRect();
    let name: string | null = element.getAttribute("aria-label");
    if (!name) {
      name = (element.innerText || "").trim().slice(0, 120);
    }
    return {
      outerHtml: element.outerHTML.slice(0, 600),
      role: element.getAttribute("role") || element.tagName.toLowerCase(),
      name,
      box: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    };
  });
  result.element = { ...identity, finalUrl: page.url() };
  await releaseState(page, locator, options.state);
  result.status = "measured";
  result.pixel = pixel;
  result.dom = dom;
  result.visibleShot = visible;
  result.mask = mask;
  return result;
};

export const measure = async (options: MeasureOptions): Promise<MeasureResult> => {
  const browser = await launchBrowser(options.headed);
  const result: MeasureResult = {
    status: "not-found",
    detail: "",
    elements: [],
  };
  try {
    const contextOptions: Record<string, unknown> = {
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: options.scale,
    };
    if (options.cookies) {
      contextOptions.storageState = options.cookies;
    }
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    await page.goto(options.url, { waitUntil: options.wait as "load", timeout: options.timeout });
    if (options.script) {
      await runScript(page, options.script);
    }
    if (options.delay > 0) {
      await Bun.sleep(options.delay);
    }
    await page.addStyleTag({ content: FREEZE_STYLE });
    for (const selector of options.selectors) {
      const measurement = await measureElement(page, selector, options);
      result.elements.push(measurement);
    }
    const measuredCount = result.elements.filter((entry) => {
      return "measured" === entry.status;
    }).length;
    if (measuredCount > 0) {
      result.status = "measured";
      result.detail = `${measuredCount}/${result.elements.length} elements measured`;
    } else {
      const passwordFields = await page.locator("input[type='password']:visible").count();
      if (passwordFields > 0) {
        result.status = "auth-rejected";
        result.detail = "landed on a login form, cookies were rejected";
      } else {
        result.status = "not-found";
        if (result.elements.length > 0 && "no-pixels" === result.elements[0].status) {
          result.status = "no-pixels";
        }
        result.detail = result.elements.map((entry) => {
          return `${entry.selector}: ${entry.detail}`;
        }).join(" | ");
      }
    }
  } finally {
    await browser.close();
  }
  return result;
};

export const ratioAgreement = (pixelRatio: number, domRatio: number | null): boolean | null => {
  let agreement: boolean | null = null;
  if (domRatio !== null) {
    const tolerance = Math.max(0.3, pixelRatio * 0.1);
    agreement = Math.abs(pixelRatio - domRatio) <= tolerance;
  }
  return agreement;
};

export const crossCheck = (pixel: PairMeasurement, dom: DomCheck): { engineDom: number | null; agree: boolean | null } => {
  let engineDom: number | null = null;
  if (!dom.unreliable && dom.fg && dom.bg) {
    engineDom = contrastRatio(hexToRgb(dom.fg), hexToRgb(dom.bg));
  }
  const agree = ratioAgreement(pixel.dominantRatio, engineDom);
  return { engineDom, agree };
};

export { toHex };
