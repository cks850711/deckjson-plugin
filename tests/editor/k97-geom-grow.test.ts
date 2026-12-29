// @vitest-environment happy-dom
/* K97: in the shape editor a point can be dragged out of the shape's old frame; after OK the frame is larger and
 * every point that was not dragged is where it was on the slide. */
import { afterEach, describe, expect, it } from "vitest";
import { normalizeDeck } from "../../src/core/model/normalize";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { slidePoint, type Placed } from "../core/k97-place";

installFakeCanvas();

type Shape = Placed & { points: { x: number; y: number }[]; [k: string]: unknown };
const base = { type: "shape", shape: "custGeom", w: 180, h: 140, pathW: 180, pathH: 140, fill: "4D9DE0" };
const tri = [{ x: 0, y: 140, moveTo: true }, { x: 90, y: 0 }, { x: 180, y: 140 }, { close: true }];
const leaf = [{ x: 0, y: 70, moveTo: true }, { x: 90, y: 0, curve: { type: "cubic", x1: 0, y1: 40, x2: 45, y2: 0 } }, { x: 180, y: 70, curve: { type: "cubic", x1: 135, y1: 0, x2: 180, y2: 40 } }, { close: true }];
const extras = {
	paras: [{ runs: [{ text: "Hi", sizePt: 18, link: "https://example.com/" }] }], lineColor: "333333", linePt: 24, alpha: 0.5,
	grad: { type: "linear", angle: 45, stops: [{ pos: 0, color: "FF0000" }, { pos: 100, color: "0000FF" }] }, shadow: { blur: 4, offset: 3, angle: 45, color: "000000", opacity: 0.4 },
};
const deck = {
	format: "deckjson", version: 1, lang: "zh-TW",
	pages: [{ id: "p1", elements: [
		{ id: "g1", x: 100, y: 80, ...base, points: tri },
		{ id: "g2", x: 400, y: 80, ...base, points: leaf },
		{ id: "r1", x: 700, y: 80, ...base, ...extras, rot: 30, flipH: true, group: "a", points: tri },
		{ id: "r2", x: 700, y: 400, ...base, group: "a", points: tri },
		{ id: "n1", x: 100, y: 400, ...base, points: [{ x: 0, y: 140, moveTo: true }, { x: 90, y: -30 }, { x: 180, y: 140 }, { close: true }] },
	] }],
	master: { elements: [{ id: "m1", x: 100, y: 80, ...base, points: tri }] },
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
const nodes = (ed: EditorInstance) => (ed.debugState().geom as unknown as { subs: { nodes: { x: number; y: number }[] }[] }).subs[0]?.nodes.map((n) => [n.x, n.y]) ?? [];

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
function drag(root: Element, c: Canvas, part: string, i: number, from: [number, number], to: [number, number]): void {
	pointer(roles(root, part)[i] as HTMLElement, "pointerdown", ...c.at(...from));
	pointer(c.svg, "pointermove", ...c.at(...to));
	pointer(c.svg, "pointerup", ...c.at(...to));
}
/** The points of a shape as they lie on the slide. */
const placed = (el: Shape) => el.points.filter((p) => "x" in p).map((p) => slidePoint(el, p.x, p.y));
const near = (a: number[] | undefined, b: number[] | undefined) => Math.hypot((a?.[0] ?? NaN) - (b?.[0] ?? NaN), (a?.[1] ?? NaN) - (b?.[1] ?? NaN));

describe("K97 dragging out of the frame", () => {
	it("K97 the top point goes above the frame, and OK makes the shape taller with the other points in place", async () => {
		const { ed, root } = await start();
		const before = placed(shapeOf(ed, "g1"));
		const c = await openOn(ed, root, "g1");
		drag(root, c, "geom-anchor", 1, [90, 0], [90, -30]);
		expect(nodes(ed)[1]).toEqual([90, -30]);
		press(root, "geom-ok");
		await tick();
		const el = shapeOf(ed, "g1");
		expect([el.x, el.y, el.w, el.h, el.pathW, el.pathH]).toEqual([100, 50, 180, 170, 180, 170]);
		const after = placed(el);
		expect(after[1]).toEqual([190, 50]);
		for (const i of [0, 2]) expect(near(after[i], before[i])).toBeLessThan(0.01);
	});

	it("K97 the room around the frame ends a quarter of the frame outside it, and the frame is still drawn", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "g1");
		expect(role(root, "geom-room")).toBeTruthy();
		expect(Number(role(root, "geom-frame").getAttribute("width"))).toBeLessThan(Number(role(root, "geom-room").getAttribute("width")));
		drag(root, c, "geom-anchor", 1, [90, 0], [900, -900]);
		expect(nodes(ed)[1]).toEqual([225, -35]);
	});

	it("K97 a point let go just outside the frame stays on the frame, and nothing but the point changes", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "g1");
		drag(root, c, "geom-anchor", 1, [90, 0], [120, -8]);
		expect(nodes(ed)[1]).toEqual([120, 0]);
		press(root, "geom-ok");
		await tick();
		const el = shapeOf(ed, "g1");
		expect([el.x, el.y, el.w, el.h]).toEqual([100, 80, 180, 140]);
		expect(el.points[1]).toEqual({ x: 120, y: 0 });
	});

	it("K97 a handle dragged out bulges the curve; the frame grows to the curve and not to the handle", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "g2");
		pointer(roles(root, "geom-anchor")[1] as HTMLElement, "pointerdown", ...c.at(90, 0));
		pointer(c.svg, "pointerup", ...c.at(90, 0));
		/* A handle is not held on the edge: it stays where it is let go, however little that is outside. */
		drag(root, c, "geom-handle", 1, [135, 0], [130, -10]);
		expect((ed.debugState().geom as unknown as { subs: { nodes: { hOut: number[] }[] }[] }).subs[0]?.nodes[1]?.hOut).toEqual([130, -10]);
		drag(root, c, "geom-handle", 1, [130, -10], [90, -30]);
		press(root, "geom-ok");
		await tick();
		const el = shapeOf(ed, "g2");
		expect(el.y).toBeLessThan(80);
		expect(el.y).toBeGreaterThan(80 - 30);
	});

	it("K97 a rotated, flipped shape in a group keeps its other points, its settings and its neighbour", async () => {
		const { ed, root } = await start();
		const old = JSON.parse(JSON.stringify(shapeOf(ed, "r1"))) as Shape;
		const mate = JSON.stringify(shapeOf(ed, "r2"));
		const c = await openOn(ed, root, "r1");
		drag(root, c, "geom-anchor", 1, [90, 0], [220, -30]);
		press(root, "geom-ok");
		await tick();
		const el = shapeOf(ed, "r1");
		const a = placed(old);
		const b = placed(el);
		for (const i of [0, 2]) expect(near(a[i], b[i])).toBeLessThan(0.01);
		expect(near(b[1], slidePoint(old, 220, -30))).toBeLessThan(0.01);
		for (const k of ["x", "y", "w", "h"] as const) expect(Number.isInteger(el[k])).toBe(true);
		const rest = (s: Shape) => Object.fromEntries(Object.entries(s).filter(([k]) => !["x", "y", "w", "h", "pathW", "pathH", "points"].includes(k)));
		expect(rest(el)).toEqual(rest(old));
		expect(JSON.stringify(shapeOf(ed, "r2"))).toBe(mate);
		/* Saved and opened again it is the same shape: nothing is rounded away. */
		const again = normalizeDeck(JSON.parse(JSON.stringify(ed.deck))).deck.pages[0]?.elements.find((e) => e.id === "r1");
		expect(again).toEqual(el);
	});

	it("K97 one undo step takes it back; Cancel changes nothing", async () => {
		const { ed, root } = await start();
		const before = JSON.stringify(ed.deck);
		let c = await openOn(ed, root, "g1");
		drag(root, c, "geom-anchor", 1, [90, 0], [90, -30]);
		press(root, "geom-cancel");
		expect(JSON.stringify(ed.deck)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
		c = await openOn(ed, root, "g1");
		drag(root, c, "geom-anchor", 1, [90, 0], [90, -30]);
		press(root, "geom-ok");
		await tick();
		expect(JSON.stringify(ed.deck)).not.toBe(before);
		ed.undo();
		await tick();
		expect(JSON.stringify(ed.deck)).toBe(before);
	});

	it("K97 opening it again and pressing OK does not make it larger, also for a shape that had a point outside", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "r1");
		drag(root, c, "geom-anchor", 1, [90, 0], [220, -30]);
		press(root, "geom-ok");
		await tick();
		for (const id of ["r1", "n1"]) {
			const first = JSON.stringify(shapeOf(ed, id));
			for (let i = 0; i < 3; i++) {
				await openOn(ed, root, id);
				press(root, "geom-ok");
				await tick();
			}
			expect(JSON.stringify(shapeOf(ed, id))).toBe(first);
		}
	});

	it("K97 a point dragged out and taken back with undo leaves the frame as it was", async () => {
		const { ed, root } = await start();
		const before = JSON.stringify(shapeOf(ed, "n1"));
		const c = await openOn(ed, root, "n1");
		drag(root, c, "geom-anchor", 0, [0, 140], [-30, 170]);
		press(root, "geom-undo");
		press(root, "geom-ok");
		await tick();
		expect(JSON.stringify(shapeOf(ed, "n1"))).toBe(before);
	});

	it("K97 a shape resized while the editor is open still keeps its other points", async () => {
		const { ed, root } = await start();
		const c = await openOn(ed, root, "g1");
		drag(root, c, "geom-anchor", 1, [90, 0], [90, -30]);
		const el = shapeOf(ed, "g1");
		el.w = 360;
		el.x = 140;
		const before = placed(el);
		press(root, "geom-ok");
		await tick();
		const after = placed(shapeOf(ed, "g1"));
		for (const i of [0, 2]) expect(near(after[i], before[i])).toBeLessThan(0.01);
	});

	it("K97 the pen draws in the room too, and a shape on the master grows", async () => {
		const { ed, root } = await start();
		press(root, "master-item");
		await tick();
		const c = await openOn(ed, root, "m1");
		press(root, "geom-clear");
		roles(root, "geom-tool")[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		for (const [x, y] of [[-40, 0], [90, 140], [180, 0]] as const) {
			pointer(c.svg, "pointerdown", ...c.at(x, y));
			pointer(c.svg, "pointerup", ...c.at(x, y));
		}
		press(root, "geom-ok");
		await tick();
		const el = shapeOf(ed, "m1");
		expect([el.x, el.y, el.w, el.h]).toEqual([60, 80, 220, 140]);
		expect(placed(el)[0]).toEqual([60, 80]);
	});
});
