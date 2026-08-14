import { chromium } from "playwright";
import type { Browser, BrowserContext, Locator, Page } from "playwright";
import { decodeShot } from "../occlusion/bitmap";
import type { Bitmap } from "../occlusion/bitmap";
import { dominantColor } from "../occlusion/samples";
import { withState } from "./element-state";
import { applyTransparency, restoreTransparency } from "./occlude";
import { domColors } from "./dom-colors";
import type { ElementIdentity, ElementProbe, LocateOutcome, MeasureOptions, OpenOutcome, ProbeElement, RawDomColors } from "../measurement/probe";

const FREEZE_STYLE = `*, *::before, *::after {
  animation-duration: 0.001s !important;
  animation-delay: 0s !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0.001s !important;
  transition-delay: 0s !important;
  caret-color: transparent !important;
}`;

const STABLE_ATTEMPTS = 12;
const STABLE_INTERVAL_MS = 150;

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (page: Page) => Promise<void>;

const launchBrowser = async (headed: boolean): Promise<Browser> => {
  let browser: Browser;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: !headed });
  } catch {
    browser = await chromium.launch({ headless: !headed });
  }
  return browser;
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

const clipForBox = (box: { x: number; y: number; width: number; height: number }, viewport: { width: number; height: number }) => {
  const pad = 8;
  return {
    x: Math.max(0, box.x - pad),
    y: Math.max(0, box.y - pad),
    width: Math.min(box.width + pad * 2, viewport.width - Math.max(0, box.x - pad)),
    height: Math.min(box.height + pad * 2, viewport.height - Math.max(0, box.y - pad)),
  };
};

export const chromiumProbe = (): ElementProbe => {
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  let page: Page | null = null;

  const requirePage = (): Page => {
    if (!page) {
      throw new Error("chromiumProbe: open() must run before any other call");
    }
    return page;
  };

  const open = async (options: MeasureOptions): Promise<OpenOutcome> => {
    browser = await launchBrowser(options.headed);
    const contextOptions: Record<string, unknown> = {
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: options.scale,
    };
    if (options.cookies) {
      contextOptions.storageState = options.cookies;
    }
    context = await browser.newContext(contextOptions);
    page = await context.newPage();
    await page.goto(options.url, { waitUntil: options.wait as "load", timeout: options.timeout });
    if (options.script) {
      await runScript(page, options.script);
    }
    if (options.delay > 0) {
      await Bun.sleep(options.delay);
    }
    await page.addStyleTag({ content: FREEZE_STYLE });
    return { ok: true };
  };

  const locate = async (selector: string): Promise<LocateOutcome> => {
    const activePage = requirePage();
    const locator = activePage.locator(selector).first();
    let found = true;
    try {
      await locator.waitFor({ state: "visible", timeout: 10000 });
    } catch {
      found = false;
    }
    let outcome: LocateOutcome = { found: false, detail: `no visible element for selector after 10s at ${activePage.url()}` };
    if (found) {
      await locator.scrollIntoViewIfNeeded();
      outcome = { found: true, element: locator };
    }
    return outcome;
  };

  const resolveTarget = async (element: ProbeElement, requested: string): Promise<string> => {
    return await detectTarget(element as Locator, requested);
  };

  const probeWithState = async <T>(element: ProbeElement, state: string | undefined, body: () => Promise<T>): Promise<T> => {
    const activePage = requirePage();
    return await withState(activePage, element as Locator, state, body);
  };

  const shootPair = async (element: ProbeElement, target: string): Promise<{ visible: Bitmap; hidden: Bitmap }> => {
    const activePage = requirePage();
    const locator = element as Locator;
    await settleFrames(activePage);
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error("element has no bounding box");
    }
    const viewport = activePage.viewportSize() as { width: number; height: number };
    const clip = clipForBox(box, viewport);
    const visibleBuffer = await stableShot(activePage, clip);
    await applyTransparency(locator, target);
    await settleFrames(activePage);
    const hiddenBuffer = await stableShot(activePage, clip);
    await restoreTransparency(activePage);
    return { visible: decodeShot(visibleBuffer), hidden: decodeShot(hiddenBuffer) };
  };

  const sampleBackdrop = async (bgSelector: string): Promise<ReturnType<typeof dominantColor> | null> => {
    const activePage = requirePage();
    const bgLocator = activePage.locator(bgSelector).first();
    const bgBox = await bgLocator.boundingBox();
    let sampled: ReturnType<typeof dominantColor> | null = null;
    if (bgBox) {
      const viewport = activePage.viewportSize() as { width: number; height: number };
      const bgClip = {
        x: Math.max(0, bgBox.x),
        y: Math.max(0, bgBox.y),
        width: Math.min(bgBox.width, viewport.width),
        height: Math.min(bgBox.height, viewport.height),
      };
      const bgBuffer = await activePage.screenshot({ clip: bgClip });
      sampled = dominantColor(decodeShot(bgBuffer));
    }
    return sampled;
  };

  const readColors = async (element: ProbeElement, target: string): Promise<RawDomColors> => {
    return await domColors(element as Locator, target);
  };

  const identify = async (element: ProbeElement): Promise<ElementIdentity> => {
    const activePage = requirePage();
    const locator = element as Locator;
    const identity = await locator.evaluate((node) => {
      const el = node as HTMLElement;
      const rect = el.getBoundingClientRect();
      let name: string | null = el.getAttribute("aria-label");
      if (!name) {
        name = (el.innerText || "").trim().slice(0, 120);
      }
      return {
        outerHtml: el.outerHTML.slice(0, 600),
        role: el.getAttribute("role") || el.tagName.toLowerCase(),
        name,
        box: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      };
    });
    return { ...identity, finalUrl: activePage.url() };
  };

  const detectLoginForm = async (): Promise<boolean> => {
    const activePage = requirePage();
    const passwordFields = await activePage.locator("input[type='password']:visible").count();
    return passwordFields > 0;
  };

  const close = async (): Promise<void> => {
    if (browser) {
      await browser.close();
    }
  };

  return {
    open,
    locate,
    resolveTarget,
    withState: probeWithState,
    shootPair,
    sampleBackdrop,
    readColors,
    identify,
    detectLoginForm,
    close,
  };
};
