import type { Locator, Page } from "playwright";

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

export const withState = async <T>(
  page: Page,
  locator: Locator,
  state: string | undefined,
  body: () => Promise<T>,
): Promise<T> => {
  let result: T;
  await applyState(page, locator, state);
  try {
    result = await body();
  } finally {
    await releaseState(page, locator, state);
  }
  return result;
};
