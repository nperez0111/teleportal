import { expect, test } from "bun:test";
import setup, { teleportalDevframe } from "teleportal/devtools/devframe";
import { teleportalDevtoolsPlugin } from "teleportal/devtools/tanstack-devtools";

test("Devframe resolves the renderer from the package or a host-provided URL", () => {
  expect(teleportalDevframe()).toMatchObject({
    type: "custom-render",
    renderer: { importFrom: "teleportal/devtools/devframe" },
  });
  expect(teleportalDevframe("/renderer.js").renderer.importFrom).toBe("/renderer.js");
});

test("both hosts reuse existing elements, including after Devframe replaces the panel", () => {
  let mounted!: (panel: HTMLDivElement) => void;
  const visited: string[] = [];
  function panel(id: string) {
    return {
      querySelector(selector: string) {
        expect(selector).toContain("teleportal-devtools");
        visited.push(id);
        return {};
      },
    } as HTMLDivElement;
  }
  setup({
    current: {
      domElements: { panel: panel("initial") },
      events: {
        on(event, listener) {
          expect(event).toBe("dom:panel:mounted");
          mounted = listener;
        },
      },
    },
  });
  mounted(panel("replacement"));
  const container = panel("tanstack");
  teleportalDevtoolsPlugin.render(container);
  teleportalDevtoolsPlugin.render(container);
  expect(visited).toEqual(["initial", "replacement", "tanstack", "tanstack"]);
});
