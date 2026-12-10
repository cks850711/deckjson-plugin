// @vitest-environment happy-dom
/* T09: a real double-click with the pen. The first press puts an anchor down and the canvas is drawn again, so the second press of
   a real double-click lands on that new anchor (not on the empty canvas as the older K32 test sends it). It has to end the path
   all the same, without a new point. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = { format: "deckjson", version: 1, lang: "zh-TW", pages: [{ id: "p1", elements: [] }] };
const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const click = (n: Element) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const press = (n: Element, type: string, x: number, y: number) => n.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
type Geom = { cur: number | null; subs: { nodes: unknown[]; closed: boolean }[] };
const geom = (ed: EditorInstance) => ed.debugState().geom as unknown as Geom;

async function draw(): Promise<{ ed: EditorInstance; root: HTMLDivElement; svg: SVGElement; at: (x: number, y: number) => [number, number] }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	click(root.querySelector('[data-role="add-shape"]') as HTMLElement);
	click(Array.from(root.querySelectorAll<HTMLElement>('[data-role="shape-option"]')).find((o) => o.dataset.shape === "custGeom") as HTMLElement);
	await tick();
	const svg = root.querySelector("svg.dje-geom-canvas") as unknown as SVGElement;
	svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
	const S = (Number(svg.getAttribute("width") ?? "0") - 32) / 180;
	return { ed, root, svg, at: (x, y) => [16 + x * S, 16 + y * S] };
}

const anchors = (root: Element) => Array.from(root.querySelectorAll<SVGElement>('[data-role="geom-anchor"]'));

describe("T09 the pen and a real double-click", () => {
	it("T09 the second press of a real double-click lands on the anchor the first press put down and ends the path without a new point", async () => {
		const { ed, root, svg, at } = await draw();
		for (const [u, v] of [[30, 30], [150, 30]] as const) {
			const [x, y] = at(u, v);
			press(svg, "pointerdown", x, y);
			press(svg, "pointerup", x, y);
		}
		const [x, y] = at(90, 70);
		press(svg, "pointerdown", x, y);
		press(svg, "pointerup", x, y);
		expect(geom(ed).subs[0]?.nodes).toHaveLength(3);
		/* the canvas was drawn again: what is under the pointer now is the third anchor */
		const under = anchors(root)[2] as SVGElement;
		press(under, "pointerdown", x + 1, y);
		press(under, "pointerup", x + 1, y);
		expect(geom(ed).cur).toBeNull();
		expect(geom(ed).subs[0]?.nodes).toHaveLength(3);
		expect(root.querySelector(".dje-first")).toBeNull();
	});

	it("T09 a press on an anchor far from the last press is not a double-click: the path goes on", async () => {
		const { ed, root, svg, at } = await draw();
		for (const [u, v] of [[30, 30], [150, 30], [90, 100]] as const) {
			const [x, y] = at(u, v);
			press(svg, "pointerdown", x, y);
			press(svg, "pointerup", x, y);
		}
		const [x, y] = at(150, 30);
		const second = anchors(root)[1] as SVGElement;
		press(second, "pointerdown", x, y);
		press(second, "pointerup", x, y);
		expect(geom(ed).cur).toBe(0);
		expect(geom(ed).subs[0]?.nodes).toHaveLength(3);
	});

	it("T09 a press on the yellow start still closes the path", async () => {
		const { ed, root, svg, at } = await draw();
		for (const [u, v] of [[30, 30], [150, 30], [90, 100]] as const) {
			const [x, y] = at(u, v);
			press(svg, "pointerdown", x, y);
			press(svg, "pointerup", x, y);
		}
		const [x, y] = at(30, 30);
		const start = anchors(root)[0] as SVGElement;
		press(start, "pointerdown", x, y);
		press(start, "pointerup", x, y);
		expect(geom(ed).cur).toBeNull();
		expect(geom(ed).subs[0]?.closed).toBe(true);
	});
});
