// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const tri = [{ x: 0, y: 140, moveTo: true }, { x: 90, y: 0 }, { x: 180, y: 140 }, { close: true }];
const arc = [{ x: 0, y: 70, moveTo: true }, { x: 0, y: 0, curve: { type: "arc", wR: 90, hR: 70, stAng: 10800000, swAng: 5400000 } }, { close: true }];
const many = Array.from({ length: 399 }, (_, i) => ({ x: (i % 180), y: Math.floor(i / 180) * 10, ...(i === 0 ? { moveTo: true } : {}) })).concat([{ close: true } as never]);
const deck = {
	format: "deckjson", version: 1, lang: "zh-TW",
	pages: [{ id: "p1", elements: [
		{ id: "g1", type: "shape", shape: "custGeom", x: 100, y: 80, w: 180, h: 140, pathW: 180, pathH: 140, fill: "4D9DE0", points: tri },
		{ id: "g5", type: "shape", shape: "custGeom", x: 100, y: 300, w: 180, h: 140, pathW: 180, pathH: 140, fill: "4D9DE0", points: arc },
		{ id: "m1", type: "shape", shape: "custGeom", x: 400, y: 80, w: 180, h: 140, pathW: 180, pathH: 140, fill: "4D9DE0", points: many },
		{ id: "r1", type: "shape", shape: "rect", x: 400, y: 300, w: 100, h: 60, fill: "4D9DE0" },
	] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const asked: string[] = [];
async function open(answers: boolean[] = []): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	asked.length = 0;
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1, services: { confirm: (m) => { asked.push(m); return Promise.resolve(answers.shift() ?? true); } } });
	opened.push(ed);
	return { ed, root };
}
const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const roles = (root: Element, r: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-role="${r}"]`));
const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const press = (ed: EditorInstance, key: string, mods: KeyboardEventInit = {}) => ed.handleKey(new KeyboardEvent("keydown", { key, cancelable: true, ...mods }));
const geom = (ed: EditorInstance) => ed.debugState().geom as unknown as { open: boolean; tool: string; sel: number[] | null; cur: number | null; undo: number; redo: number; W: number; subs: { closed: boolean; nodes: { x: number; y: number; hIn: number[] | null; hOut: number[] | null }[] }[] };
const pointer = (n: Element, type: string, x: number, y: number, extra: MouseEventInit = {}) => n.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...extra }));

/** The canvas of the open editor, with its box at the screen origin (happy-dom measures nothing). */
function canvas(root: Element): { svg: SVGElement; at: (x: number, y: number) => [number, number] } {
	const svg = root.querySelector("svg.dje-geom-canvas") as unknown as SVGElement;
	svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
	const S = Number(svg.getAttribute("width") ?? "0") > 0 ? (Number(svg.getAttribute("width")) - 32) / 180 : 1;
	return { svg, at: (x, y) => [16 + x * S, 16 + y * S] };
}
const tap = (c: ReturnType<typeof canvas>, x: number, y: number) => {
	const [sx, sy] = c.at(x, y);
	pointer(c.svg, "pointerdown", sx, sy);
	pointer(c.svg, "pointerup", sx, sy);
};
const shapeEl = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as { points: Record<string, unknown>[]; pathW: number };

async function openShape(root: Element, id: string): Promise<void> {
	click(roles(root, "geom-open").length ? role(root, "geom-open") : role(root, "geom-open"));
	await tick();
	void id;
}

describe("K32 opening the shape editor", () => {
	it("K32 the gallery ends with the custom geometry, which opens the editor on an empty canvas with the pen", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "custGeom") as HTMLElement);
		await tick();
		const g = geom(ed);
		expect(g.open).toBe(true);
		expect(g.tool).toBe("pen");
		expect(g.subs).toEqual([]);
		expect(role(root, "geom-panel").hidden).toBe(false);
		expect(shapeEl(ed, ed.debugState().selection[0] ?? "").points).toHaveLength(6);
	});

	it("K32 the panel offers Open for a custom geometry, Convert for a built-in shape and neither for a text box", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		expect(role(root, "geom-open")).toBeTruthy();
		expect(role(root, "geom-convert")).toBeNull();
		ed.setSelection(["r1"]);
		expect(role(root, "geom-convert")).toBeTruthy();
		expect(role(root, "geom-open")).toBeNull();
	});

	it("K32 Open shows the stored points on the edit tool, and the editor is closed before", async () => {
		const { ed, root } = await open();
		expect(geom(ed).open).toBe(false);
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		const g = geom(ed);
		expect(g.tool).toBe("edit");
		expect(g.subs[0]?.closed).toBe(true);
		expect(g.subs[0]?.nodes.map((n) => [n.x, n.y])).toEqual([[0, 140], [90, 0], [180, 140]]);
		expect(role(root, "geom-info").textContent).toBe("3 點 · 1 條子路徑 · 座標空間 180×140");
		expect(roles(root, "geom-anchor")).toHaveLength(3);
		expect(roles(root, "geom-segment")).toHaveLength(3);
	});

	it("K32 a shape with an arc asks first; refusing leaves the editor closed, accepting folds the arc", async () => {
		const no = await open([false]);
		no.ed.setSelection(["g5"]);
		await openShape(no.root, "g5");
		expect(geom(no.ed).open).toBe(false);
		expect(asked).toHaveLength(1);
		const yes = await open([true]);
		yes.ed.setSelection(["g5"]);
		await openShape(yes.root, "g5");
		expect(geom(yes.ed).open).toBe(true);
		expect(geom(yes.ed).subs[0]?.nodes[0]?.hOut).not.toBeNull();
	});

	it("K32 without a way to ask, an arc is not folded", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
		opened.push(ed);
		ed.setSelection(["g5"]);
		click(role(root, "geom-open"));
		await tick();
		expect(geom(ed).open).toBe(false);
	});
});

describe("K32 drawing with the pen", () => {
	async function draw(): Promise<{ ed: EditorInstance; root: HTMLDivElement; c: ReturnType<typeof canvas> }> {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "custGeom") as HTMLElement);
		await tick();
		return { ed, root, c: canvas(root) };
	}

	it("K32 clicks put corner anchors on the grid, the first one is the yellow start", async () => {
		const { ed, root, c } = await draw();
		tap(c, 23, 37);
		tap(c, 150, 30);
		tap(c, 150, 110);
		const g = geom(ed);
		expect(g.subs[0]?.nodes.map((n) => [n.x, n.y])).toEqual([[20, 40], [150, 30], [150, 110]]);
		expect(g.cur).toBe(0);
		expect(roles(root, "geom-anchor")[0]?.dataset.first).toBe("true");
		expect(roles(root, "geom-anchor")[1]?.dataset.first).toBeUndefined();
	});

	it("K32 pressing and dragging pulls out two mirrored handles", async () => {
		const { ed, c } = await draw();
		const [x0, y0] = c.at(90, 30);
		pointer(c.svg, "pointerdown", x0, y0);
		const [x1, y1] = c.at(130, 30);
		pointer(c.svg, "pointermove", x1, y1);
		pointer(c.svg, "pointerup", x1, y1);
		const n = geom(ed).subs[0]?.nodes[0];
		expect(n?.hOut).toEqual([130, 30]);
		expect(n?.hIn).toEqual([50, 30]);
	});

	it("K32 clicking the yellow start closes the path and ends it; the next click starts a new subpath", async () => {
		const { ed, root, c } = await draw();
		for (const [x, y] of [[30, 110], [90, 30], [150, 110]] as const) tap(c, x, y);
		const first = roles(root, "geom-anchor")[0] as unknown as SVGElement;
		const [sx, sy] = c.at(30, 110);
		pointer(first, "pointerdown", sx, sy);
		expect(geom(ed).subs[0]?.closed).toBe(true);
		expect(geom(ed).cur).toBeNull();
		tap(c, 60, 60);
		expect(geom(ed).subs).toHaveLength(2);
	});

	it("K32 Delete takes back the last anchor and Esc ends the path before it closes the editor", async () => {
		const { ed, c } = await draw();
		tap(c, 30, 30);
		tap(c, 150, 30);
		press(ed, "Delete");
		expect(geom(ed).subs[0]?.nodes).toHaveLength(1);
		tap(c, 120, 30);
		press(ed, "Escape");
		expect(geom(ed).open).toBe(true);
		expect(geom(ed).cur).toBeNull();
		press(ed, "Escape");
		expect(geom(ed).open).toBe(false);
	});

	it("K32 undo inside the editor steps back one anchor and leaves the slide's own history alone", async () => {
		const { ed, c } = await draw();
		const slideSteps = ed.history.canUndo();
		tap(c, 30, 30);
		tap(c, 150, 30);
		press(ed, "z", { ctrlKey: true });
		expect(geom(ed).subs[0]?.nodes).toHaveLength(1);
		press(ed, "z", { ctrlKey: true, shiftKey: true });
		expect(geom(ed).subs[0]?.nodes).toHaveLength(2);
		expect(ed.history.canUndo()).toBe(slideSteps);
	});

	it("K32 a double click event on empty canvas ends the path", async () => {
		const { ed, c } = await draw();
		tap(c, 30, 30);
		tap(c, 150, 30);
		const [x, y] = c.at(90, 70);
		pointer(c.svg, "dblclick", x, y);
		expect(geom(ed).cur).toBeNull();
	});

	it("K32 a real double press on empty canvas ends the path without adding a point", async () => {
		const { ed, c } = await draw();
		tap(c, 30, 30);
		const [x, y] = c.at(90, 70);
		pointer(c.svg, "pointerdown", x, y, { });
		pointer(c.svg, "pointerup", x, y);
		pointer(c.svg, "pointerdown", x + 1, y);
		pointer(c.svg, "pointerup", x + 1, y);
		expect(geom(ed).cur).toBeNull();
		expect(geom(ed).subs[0]?.nodes).toHaveLength(2);
	});
});

async function addTwoPoints(root: Element): Promise<void> {
	click(roles(root, "geom-tool").find((b) => b.dataset.tool === "pen") as HTMLElement);
	const c = canvas(root);
	tap(c, 80, 70);
	tap(c, 120, 70);
	await tick();
}

describe("K32 editing points and saving", () => {
	it("K32 OK stores the drawn path as the shape's own custom geometry in one slide undo step", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "custGeom") as HTMLElement);
		await tick();
		const c = canvas(root);
		for (const [x, y] of [[30, 110], [90, 30], [150, 110], [30, 110]] as const) tap(c, x, y);
		await tick();
		const id = ed.debugState().selection[0] ?? "";
		const before = JSON.stringify(shapeEl(ed, id).points);
		click(role(root, "geom-ok"));
		await tick();
		expect(geom(ed).open).toBe(false);
		expect(shapeEl(ed, id).points[0]).toEqual({ x: 30, y: 110, moveTo: true });
		expect(shapeEl(ed, id).pathW).toBe(180);
		ed.undo();
		await tick();
		expect(JSON.stringify(shapeEl(ed, id).points)).toBe(before);
	});

	it("K32 Cancel, the cross and Esc close without saving", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		for (const way of ["geom-cancel", "geom-close", "esc"]) {
			await openShape(root, "g1");
			await tick();
			press(ed, "Delete");
			if (way === "esc") press(ed, "Escape");
			else click(role(root, way));
			expect(geom(ed).open).toBe(false);
			expect(shapeEl(ed, "g1").points).toHaveLength(4);
		}
	});

	it("K32 Delete removes the selected anchor, Backspace too, and Ctrl+Z brings it back", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		const c = canvas(root);
		const anchorAt = (i: number) => roles(root, "geom-anchor")[i] as unknown as SVGElement;
		const [x, y] = c.at(90, 0);
		pointer(anchorAt(1), "pointerdown", x, y);
		pointer(c.svg, "pointerup", x, y);
		expect(geom(ed).sel).toEqual([0, 1]);
		press(ed, "Delete");
		expect(geom(ed).subs[0]?.nodes).toHaveLength(2);
		expect(geom(ed).sel).toBeNull();
		press(ed, "z", { metaKey: true });
		expect(geom(ed).subs[0]?.nodes).toHaveLength(3);
		expect(ed.elements().some((e) => e.id === "g1")).toBe(true);
	});

	it("K32 a dblclick event on an anchor toggles it smooth and back; a real double press toggles once", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		const c = canvas(root);
		const a1 = () => roles(root, "geom-anchor")[1] as unknown as SVGElement;
		const [x, y] = c.at(90, 0);
		pointer(a1(), "dblclick", x, y);
		expect(geom(ed).subs[0]?.nodes[1]?.hIn).toEqual([45, 0]);
		pointer(a1(), "dblclick", x, y);
		expect(geom(ed).subs[0]?.nodes[1]?.hIn).toBeNull();
		pointer(a1(), "pointerdown", x, y);
		pointer(c.svg, "pointerup", x, y);
		pointer(a1(), "pointerdown", x, y);
		pointer(c.svg, "pointerup", x, y);
		pointer(a1(), "dblclick", x, y);
		expect(geom(ed).subs[0]?.nodes[1]?.hIn).toEqual([45, 0]);
	});

	it("K32 clicking a segment cuts it in half and selects the new anchor; in the pen tool there are no segment areas", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		const seg = roles(root, "geom-segment")[0] as unknown as SVGElement;
		const c = canvas(root);
		pointer(seg, "pointerdown", ...c.at(45, 70));
		expect(geom(ed).subs[0]?.nodes[1]).toMatchObject({ x: 45, y: 70 });
		expect(geom(ed).sel).toEqual([0, 1]);
		click(roles(root, "geom-tool").find((b) => b.dataset.tool === "pen") as HTMLElement);
		expect(roles(root, "geom-segment")).toHaveLength(0);
		expect(geom(ed).sel).toBeNull();
	});

	it("K32 Clear empties the canvas and can be undone; Flip reverses the last subpath", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		click(role(root, "geom-flip"));
		expect(geom(ed).subs[0]?.nodes.map((n) => n.x)).toEqual([0, 180, 90]);
		click(role(root, "geom-clear"));
		expect(geom(ed).subs).toEqual([]);
		click(role(root, "geom-undo"));
		expect(geom(ed).subs[0]?.nodes).toHaveLength(3);
		click(role(root, "geom-redo"));
		expect(geom(ed).subs).toEqual([]);
	});

	it("K32 more than 400 points asks first; refusing keeps the editor open, accepting keeps 400 points", async () => {
		const no = await open([false]);
		no.ed.setSelection(["m1"]);
		await openShape(no.root, "m1");
		await addTwoPoints(no.root);
		click(role(no.root, "geom-ok"));
		await tick();
		expect(geom(no.ed).open).toBe(true);
		expect(asked[0]).toBe("共 402 個點，超過上限 400，多的會被截掉。仍要套用嗎？");
		const yes = await open([true]);
		yes.ed.setSelection(["m1"]);
		await openShape(yes.root, "m1");
		await addTwoPoints(yes.root);
		click(role(yes.root, "geom-ok"));
		await tick();
		expect(geom(yes.ed).open).toBe(false);
		expect(shapeEl(yes.ed, "m1").points).toHaveLength(400);
	});

	it("K32 the editor's keys are not the slide's: Delete does not remove the shape, arrows do not nudge it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["g1"]);
		await openShape(root, "g1");
		expect(press(ed, "Delete")).toBe(true);
		expect(press(ed, "ArrowRight")).toBe(false);
		expect((ed.elements().find((e) => e.id === "g1") as unknown as { x: number }).x).toBe(100);
	});

	it("K32 the grid menu and the snap box set where a click lands", async () => {
		const { ed, root } = await open();
		click(role(root, "add-shape"));
		click(roles(root, "shape-option").find((o) => o.dataset.shape === "custGeom") as HTMLElement);
		await tick();
		const grid = role(root, "geom-grid") as unknown as HTMLSelectElement;
		grid.value = "25";
		grid.dispatchEvent(new Event("change", { bubbles: true }));
		const c = canvas(root);
		tap(c, 23, 37);
		expect(geom(ed).subs[0]?.nodes[0]).toMatchObject({ x: 25, y: 25 });
		const snap = role(root, "geom-snap") as unknown as HTMLInputElement;
		snap.checked = false;
		tap(c, 97, 66);
		expect(geom(ed).subs[0]?.nodes[1]?.x).toBeCloseTo(97, 0);
	});
});
