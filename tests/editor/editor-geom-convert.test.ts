// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

const deck = {
	format: "deckjson", version: 1, lang: "zh-TW",
	pages: [{ id: "p1", elements: [
		{ id: "r1", type: "shape", shape: "rect", x: 100, y: 80, w: 140, h: 105, fill: "4D9DE0" },
		{ id: "rr", type: "shape", shape: "roundRect", x: 300, y: 80, w: 140, h: 105, rot: 30, adjs: [30000], flipH: true, fill: "4D9DE0", text: "hello" },
		{ id: "sm", type: "shape", shape: "smileyFace", x: 100, y: 300, w: 140, h: 105, fill: "4D9DE0" },
		{ id: "vs", type: "shape", shape: "verticalScroll", x: 300, y: 300, w: 140, h: 105, fill: "4D9DE0" },
		{ id: "el", type: "shape", shape: "ellipse", x: 500, y: 300, w: 33.4, h: 16.6, fill: "4D9DE0" },
		{ id: "ln", type: "shape", shape: "line", x: 500, y: 80, w: 200, h: 0, lineColor: "000000" },
	] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	if (nativeHitTest) (window.SVGGeometryElement.prototype as unknown as Record<string, unknown>).isPointInFill = nativeHitTest;
});

/* happy-dom's own isPointInFill refuses plain points and cannot hit-test: this stand-in answers like a
   browser would for two fill rules that differ. */
const nativeHitTest = (window.SVGGeometryElement.prototype as unknown as Record<string, unknown>).isPointInFill;
function rulesDiffer(): void {
	(window.SVGGeometryElement.prototype as unknown as Record<string, unknown>).isPointInFill = function (this: Element) { return this.getAttribute("fill-rule") === "evenodd"; };
}

const asked: string[] = [];
async function open(answers: boolean[] = [], lang: "zh" | "en" = "zh"): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	asked.length = 0;
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "t", zoom: 1, services: { confirm: (m) => { asked.push(m); return Promise.resolve(answers.shift() ?? true); } } });
	opened.push(ed);
	return { ed, root };
}
const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`) as HTMLElement;
const click = (n: HTMLElement) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const tick = () => new Promise((r) => setTimeout(r, 0));
const geom = (ed: EditorInstance) => ed.debugState().geom as unknown as { open: boolean; tool: string; W: number; H: number; subs: { nodes: unknown[] }[] };
const shapeEl = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as { shape: string; pathW?: number; pathH?: number; adjs?: unknown; points?: Record<string, unknown>[]; rot: number; flipH?: boolean; text?: string; w: number; h: number };

async function convert(ed: EditorInstance, root: Element, id: string): Promise<void> {
	ed.setSelection([id]);
	click(role(root, "geom-convert"));
	await tick();
	await tick();
}

describe("K33 converting a built-in shape to editable points", () => {
	it("K33 the warning names the shape, lists what is lost and ends with the question", async () => {
		const { ed, root } = await open([false]);
		await convert(ed, root, "r1");
		expect(asked).toEqual([[
			"把「矩形」轉成自訂幾何後：",
			"• 黃色調整點會消失（自訂幾何在 PowerPoint 內沒有黃點）",
			"• 換不回內建形狀（同 PowerPoint 的「編輯端點」，單向）",
			"",
			"要繼續嗎？",
		].join("\n")]);
	});

	it("K33 refusing the warning changes nothing and opens nothing", async () => {
		const { ed, root } = await open([false]);
		await convert(ed, root, "rr");
		const el = shapeEl(ed, "rr");
		expect(el.shape).toBe("roundRect");
		expect(el.adjs).toEqual([30000]);
		expect(el.points).toBeUndefined();
		expect(geom(ed).open).toBe(false);
		expect(role(root, "geom-convert")).toBeTruthy();
	});

	it("K33 accepting makes a custom geometry in the shape's size, keeps rotation, flip and text, and opens the edit tool", async () => {
		const { ed, root } = await open([true, true]);
		await convert(ed, root, "rr");
		const el = shapeEl(ed, "rr");
		expect(el.shape).toBe("custGeom");
		expect([el.pathW, el.pathH]).toEqual([140, 105]);
		expect(el.adjs).toBeUndefined();
		expect(el.points?.[0]?.moveTo).toBe(true);
		expect(el.points?.some((p) => p.close === true)).toBe(true);
		expect([el.rot, el.flipH, el.text, el.w, el.h]).toEqual([30, true, "hello", 140, 105]);
		const g = geom(ed);
		expect(g.open).toBe(true);
		expect(g.tool).toBe("edit");
		expect([g.W, g.H]).toEqual([140, 105]);
		expect(g.subs.length).toBeGreaterThan(0);
	});

	it("K33 the path space of a tiny shape is rounded to whole units and at least 1", async () => {
		const { ed, root } = await open([true, true]);
		await convert(ed, root, "el");
		expect([shapeEl(ed, "el").pathW, shapeEl(ed, "el").pathH]).toEqual([33, 17]);
	});

	it("K33 the whole conversion is one undo step back to the built-in shape and its adjust values", async () => {
		const { ed, root } = await open([true, true]);
		await convert(ed, root, "rr");
		click(role(root, "geom-cancel"));
		expect(shapeEl(ed, "rr").shape).toBe("custGeom");
		ed.undo();
		await tick();
		const el = shapeEl(ed, "rr");
		expect(el.shape).toBe("roundRect");
		expect(el.adjs).toEqual([30000]);
		expect(el.points).toBeUndefined();
	});

	it("K33 a shape with arcs asks a second time; refusing it keeps the converted shape and leaves the editor closed", async () => {
		const { ed, root } = await open([true, false]);
		await convert(ed, root, "rr");
		expect(asked).toHaveLength(2);
		expect(asked[1]).toContain("這個圖形含圓弧段");
		expect(shapeEl(ed, "rr").shape).toBe("custGeom");
		expect(geom(ed).open).toBe(false);
	});

	it("K33 a shape without arcs asks only once", async () => {
		const { ed, root } = await open([true]);
		await convert(ed, root, "r1");
		expect(asked).toHaveLength(1);
		expect(geom(ed).open).toBe(true);
	});

	it("K33 OK in the editor saves the arcs as cubic curves, Cancel keeps the converted shape", async () => {
		const { ed, root } = await open([true, true]);
		await convert(ed, root, "rr");
		click(role(root, "geom-ok"));
		await tick();
		const pts = shapeEl(ed, "rr").points ?? [];
		expect(pts.some((p) => (p.curve as { type?: string } | undefined)?.type === "arc")).toBe(false);
		expect(pts.some((p) => (p.curve as { type?: string } | undefined)?.type === "cubic")).toBe(true);
		expect(geom(ed).open).toBe(false);
	});

	it("K33 parts with different fills or outlines add a warning line", async () => {
		const { ed, root } = await open([false]);
		await convert(ed, root, "sm");
		expect(asked[0]).toContain("把「笑臉」轉成自訂幾何後：");
		expect(asked[0]).toContain("• 這個形狀的各部分原本填色／外框設定不同，轉換後會變成同一種填色（外觀會變）");
		expect(asked[0]).not.toContain("鏤空");
	});

	it("K33 a shape whose fill rule changes its look adds the hollow warning, measured on the real outline", async () => {
		rulesDiffer();
		const { ed, root } = await open([false]);
		await convert(ed, root, "vs");
		expect(asked[0]).toContain("• 這個形狀轉換後中間會多出鏤空（內建形狀與自訂幾何的填充規則不同，PowerPoint 上也會是鏤空的）");
		expect(asked[0]?.split("\n").slice(-2)).toEqual(["", "要繼續嗎？"]);
		expect(document.querySelectorAll(".dje-ghost-svg")).toHaveLength(0);
	});

	it("K33 where the browser cannot hit-test, the hollow warning is left out", async () => {
		const { ed, root } = await open([false]);
		await convert(ed, root, "vs");
		expect(asked[0]).not.toContain("鏤空");
	});

	it("K33 a shape with one subpath never gets the hollow warning, even if the stand-in disagrees", async () => {
		rulesDiffer();
		const { ed, root } = await open([false]);
		await convert(ed, root, "r1");
		expect(asked[0]).not.toContain("鏤空");
	});

	it("K33 the question is asked in the interface language", async () => {
		const { ed, root } = await open([false], "en");
		await convert(ed, root, "r1");
		expect(asked[0]).not.toMatch(/[一-鿿]/);
		expect(asked[0]).toContain("Rectangle");
		expect(asked[0]?.endsWith("Continue?")).toBe(true);
	});

	it("K33 after converting, the panel offers Open instead of Convert; a line offers neither", async () => {
		const { ed, root } = await open([true]);
		await convert(ed, root, "r1");
		click(role(root, "geom-cancel"));
		expect(role(root, "geom-convert")).toBeNull();
		expect(role(root, "geom-open")).toBeTruthy();
		ed.setSelection(["ln"]);
		expect(role(root, "geom-convert")).toBeNull();
		expect(role(root, "geom-open")).toBeNull();
	});

	it("K33 without a way to ask, nothing is converted", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: structuredClone(deck), lang: "zh", idPrefix: "t", zoom: 1 });
		opened.push(ed);
		await convert(ed, root, "r1");
		expect(shapeEl(ed, "r1").shape).toBe("rect");
	});
});
