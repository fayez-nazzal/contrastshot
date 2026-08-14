import type { Locator, Page } from "playwright";

export const applyTransparency = async (locator: Locator, target: string) => {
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

export const restoreTransparency = async (page: Page) => {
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
