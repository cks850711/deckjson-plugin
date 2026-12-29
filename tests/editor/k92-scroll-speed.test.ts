// @vitest-environment happy-dom
/* K92: moving the pointer all the time at the edge of the page list scrolls it about as far, in the same time, as
 * letting it rest there. */
import { expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
installFakeCanvas();
const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 140, width: 140, height, x: 0, y: top }) as DOMRect;
const ev = (type: string, y: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 20, clientY: y, pointerId: 1, button: 0 });
/** How fast the list scrolls, in px per ms, after so many moves at its bottom edge. */
async function far(moves: number): Promise<number> {
	const root = document.body.appendChild(document.createElement("div"));
	const pages = Array.from({ length: 300 }, (_, i) => ({ id: `p${String(i)}`, elements: [] }));
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages }, lang: "zh", zoom: 1 });
	const list = root.querySelector('[data-role="page-panel"]') as HTMLElement;
	let at = 0;
	Object.defineProperty(list, "clientHeight", { value: 400 });
	Object.defineProperty(list, "scrollHeight", { value: 30000 });
	Object.defineProperty(list, "scrollTop", { get: () => at, set: (v: number) => void (at = v) });
	list.getBoundingClientRect = () => box(100, 400);
	list.querySelector('[data-role="page-item"]')?.dispatchEvent(ev("pointerdown", 150));
	list.dispatchEvent(ev("pointermove", 300));
	for (let i = 0; i < moves; i++) list.dispatchEvent(ev("pointermove", 495 + (i % 2)));
	const t0 = performance.now();
	await new Promise((r) => setTimeout(r, 300));
	const speed = at / (performance.now() - t0);
	ed.destroy();
	return speed;
}
it("K92 20 moves at the edge scroll no faster than one", async () => {
	const one = await far(1);
	expect(one).toBeGreaterThan(0);
	expect(await far(20)).toBeLessThan(one * 2);
});
