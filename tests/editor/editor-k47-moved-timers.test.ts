// @vitest-environment happy-dom
/* After a move, a timer number of the old window must not be cleared in the new one. */
import { Window as HappyWindow } from "happy-dom";
import { expect, it, vi } from "vitest";
import { followWindow, mount } from "../../src/editor/index";
it("K47 no foreign timer is cleared in the window the tab arrives in", async () => {
	const pop = new HappyWindow() as unknown as Window & typeof globalThis;
	const root = pop.document.body.appendChild(pop.document.createElement("div"));
	let n = 100;
	vi.spyOn(pop, "setTimeout").mockImplementation((() => ++n) as never);
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "t0", type: "text", x: 1, y: 1, w: 90, h: 40, text: "a" }] }] }, lang: "en" });
	const mine = new Set<unknown>();
	const real = window.setTimeout.bind(window);
	vi.spyOn(window, "setTimeout").mockImplementation(((f: () => void, ms: number) => { const id = real(f, ms); mine.add(id); return id; }) as never);
	const cleared: unknown[] = [];
	vi.spyOn(window, "clearTimeout").mockImplementation((id: unknown) => void cleared.push(id));
	document.body.appendChild(root);
	followWindow(ed);
	await ed.render();
	expect(cleared.filter((id) => typeof id === "number" && id > 0 && !mine.has(id))).toEqual([]);
	ed.destroy();
});
