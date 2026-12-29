// @vitest-environment happy-dom
// Cases that stayed green when the guard behind them was taken out.
import { expect, it, vi } from "vitest";
import { page as htmlPage, table, td, useFakeLayout } from "./paste-table-helpers";
import { pasteEvent } from "./image-helpers";
import { click, items, layOut, open, order, pointer, role, wait, W, H } from "./sorter-helpers";
useFakeLayout();
const on = (r: Element) => r.querySelector(".dje-sorting") !== null;
it("K94 a table still being measured when the sorter opens: the slide comes back with it", async () => {
	const o = await open();
	const e = pasteEvent([]);
	const data: Record<string, string> = { "text/html": htmlPage(table([[td("x"), td("y")]])) };
	Object.assign((e as ClipboardEvent).clipboardData as object, { getData: (t: string) => data[t] ?? "", types: Object.keys(data) });
	const n = o.ed.elements().length;
	o.root.dispatchEvent(e);
	const late = o.ed.elements().length === n;
	click(o.button);
	await wait(60);
	expect(late).toBe(true);
	expect(o.ed.elements().length).toBe(n + 1);
	expect(on(o.root)).toBe(false);
});
it("K94 an element being dragged when the sorter opens stays where it is afterwards", async () => {
	const o = await open();
	const slide = role(o.root, "slide");
	slide.querySelector('[data-id="s1"]')?.dispatchEvent(pointer("pointerdown", 600, 120));
	slide.dispatchEvent(pointer("pointermove", 640, 120));
	const x = () => (o.ed.elements()[1] as unknown as { x: number }).x;
	const at = x();
	expect(at).not.toBe(560);
	click(o.button);
	click(o.button);
	slide.dispatchEvent(pointer("pointermove", 900, 120));
	expect(x()).toBe(at);
});
it("K95 with no row in sight the page stays where it is", async () => {
	const o = await open();
	click(o.button);
	layOut(o);
	const b = o.item("p5").getBoundingClientRect();
	o.item("p5").dispatchEvent(pointer("pointerdown", b.left + W / 2, b.top + H / 2));
	vi.spyOn(o.list, "getBoundingClientRect").mockReturnValue({ left: 0, top: 5000, right: 660, bottom: 5030, width: 660, height: 30, x: 0, y: 5000 } as DOMRect);
	o.list.dispatchEvent(pointer("pointermove", 20, 150));
	o.list.dispatchEvent(pointer("pointerup", 20, 150));
	expect(order(o.ed)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
	expect(items(o.root)).toHaveLength(7);
});
it("K96 a chart in a thumbnail asks for no address", async () => {
	const o = await open();
	const asked: string[] = [];
	const Real = window.Image;
	vi.spyOn(window, "Image").mockImplementation(function () {
		const img = new Real();
		Object.defineProperty(img, "src", { get: () => "", set: (v: string) => void asked.push(v) });
		return img;
	});
	(o.ed.deck.pages[1] as { elements: unknown[] }).elements.push({ id: "cx", type: "chart", x: 10, y: 10, w: 200, h: 100, option: { animation: false, graphic: [{ type: "image", style: { image: "http://evil.test/a.png", width: 20, height: 20 } }], xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "line", symbol: "image://http://evil.test/b.png", data: [1] }] } });
	await o.ed.render();
	await o.ed.thumbsSettled();
	expect(o.item("p2").querySelector("[_echarts_instance_], img")).not.toBeNull();
	expect(asked.filter((a) => a.startsWith("http"))).toEqual([]);
});
