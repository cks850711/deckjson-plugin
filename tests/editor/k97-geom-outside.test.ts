// @vitest-environment happy-dom
/* K97: a shape may have a point outside its frame from the start (the tail of a callout). In the shape editor a press
 * on that point that moves nothing is no drag out of the frame: after OK the frame is as it was. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import type { Placed } from "../core/k97-place";

installFakeCanvas();

type Shape = Placed & { points: { x: number; y: number }[]; [k: string]: unknown };
const base = { type: "shape", shape: "custGeom", w: 180, h: 140, pathW: 180, pathH: 140, fill: "4D9DE0" };
const deck = {
	format: "deckjson", version: 1, lang: "zh-TW",
	pages: [{ id: "p1", elements: [
		{ id: "n1", x: 100, y: 400, ...base, points: [{ x: 0, y: 140, moveTo: true }, { x: 90, y: -30 }, { x: 180, y: 140 }, { close: true }] },
	] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
async function start(): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1, services: { confirm: () => Promise.resolve(true) } });
	opened.push(ed);
	return { ed, root };
}
const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const roles = (root: Element, r: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
const tick = () => new Promise((r) => setTimeout(r, 0));
const press = (root: Element, r: string) => role(root, r).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const pointer = (n: Element, type: string, x: number, y: number) => n.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
const shapeOf = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as Shape;
const boxOf = (ed: EditorInstance): number[] => { const e = shapeOf(ed, "n1"); return [e.x, e.y, e.w, e.h]; };

async function openOn(ed: EditorInstance, root: Element, id: string): Promise<{ svg: SVGElement; at: (x: number, y: number) => [number, number] }> {
	ed.setSelection([id]);
	press(root, "geom-open");
	await tick();
	const svg = root.querySelector("svg.dje-geom-canvas") as unknown as SVGElement;
	svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
	const fr = role(root, "geom-frame");
	const S = Number(fr.getAttribute("width")) / (ed.debugState().geom as unknown as { W: number }).W;
	return { svg, at: (x, y) => [Number(fr.getAttribute("x")) + x * S, Number(fr.getAttribute("y")) + y * S] };
}
type Canvas = Awaited<ReturnType<typeof openOn>>;
function drag(root: Element, c: Canvas, part: string, i: number, from: [number, number], ...to: [number, number][]): void {
	pointer(roles(root, part)[i] as HTMLElement, "pointerdown", ...c.at(...from));
	for (const p of to) pointer(c.svg, "pointermove", ...c.at(...p));
	pointer(c.svg, "pointerup", ...c.at(...(to[to.length - 1] ?? from)));
}
async function ok(root: Element): Promise<void> {
	press(root, "geom-ok");
	await tick();
}

describe("K97 a point that was outside before and is only pressed", () => {
	it.each([["a click", 1], ["a double-click", 2], ["a press that moves by nothing", 0]] as const)("K97 %s, then OK: the frame stays", async (_n, presses) => {
		const { ed, root } = await start();
		const before = boxOf(ed);
		const c = await openOn(ed, root, "n1");
		if (!presses) drag(root, c, "geom-anchor", 1, [90, -30], [90, -30]);
		for (let i = 0; i < presses; i++) {
			pointer(roles(root, "geom-anchor")[1] as HTMLElement, "pointerdown", ...c.at(90, -30));
			pointer(c.svg, "pointerup", ...c.at(90, -30));
		}
		await ok(root);
		expect(boxOf(ed)).toEqual(before);
	});

	it("K97 dragged away and back in one drag, then OK: the frame stays", async () => {
		const { ed, root } = await start();
		const before = boxOf(ed);
		const c = await openOn(ed, root, "n1");
		drag(root, c, "geom-anchor", 1, [90, -30], [120, 40], [90, -30]);
		await ok(root);
		expect(boxOf(ed)).toEqual(before);
	});
});

describe("K97 a point that a drag did move outside", () => {
	it("K97 dragged from one place outside to another: the frame grows", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "n1");
		drag(root, c, "geom-anchor", 1, [90, -30], [100, -20]);
		await ok(root);
		expect(boxOf(ed)).toEqual([100, 380, 180, 160]);
	});

	it("K97 a click on it afterwards does not take that back: the frame grows", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "n1");
		drag(root, c, "geom-anchor", 0, [0, 140], [0, 170]);
		drag(root, c, "geom-anchor", 0, [0, 170]);
		drag(root, c, "geom-anchor", 0, [0, 170], [0, 170]);
		await ok(root);
		expect(boxOf(ed)[3]).toBeGreaterThanOrEqual(200);
	});
});
