import { describe, expect, it } from "vitest";
import { duplicateElements, galleryShapes, newChart, newShape, newTable, newTextBox, removeElements } from "../../src/core/model/insert";
import { LINE_KINDS, SHAPES } from "../../src/core/model/shapes";
import type { PageElement } from "../../src/core/model/types";

const t = (s: string, ...a: (string | number)[]) => s.replace(/\{(\d+)\}/g, (_m, i: string) => String(a[Number(i)]));
const one = (id: string) => () => id;

describe("what the toolbar inserts", () => {
	it("K11 a text box is 420 by 60 at 120,120 with one 18 pt line of the placeholder text", () => {
		expect(newTextBox("e1", t)).toEqual({
			id: "e1", type: "text", x: 120, y: 120, w: 420, h: 60, valign: "top", fill: null, lineColor: null,
			paras: [{ align: "left", runs: [{ text: "雙擊編輯文字", bold: false, italic: false, color: "1A1A1A", sizePt: 18 }] }],
		});
	});

	it("K11 the placeholder text comes from the translator", () => {
		const el = newTextBox("e1", (s) => `<${s}>`) as { paras: { runs: { text: string }[] }[] };
		expect(el.paras[0]?.runs[0]?.text).toBe("<雙擊編輯文字>");
	});

	it("K11 a table is 3 by 3 at 120,200 with a bold shaded centred header row", () => {
		const el = newTable("e2", t) as unknown as { cells: Record<string, unknown>[][]; colW: number[]; rowH: number[]; border: unknown; x: number; y: number };
		expect([el.x, el.y]).toEqual([120, 200]);
		expect(el.colW).toEqual([140, 140, 140]);
		expect(el.rowH).toEqual([30, 28, 28]);
		expect(el.border).toEqual({ pt: 0.75, color: "999999" });
		expect(el.cells.map((r) => r.length)).toEqual([3, 3, 3]);
		expect(el.cells[0]?.[1]).toEqual({
			text: "欄位2", bold: true, italic: false, color: "1A1A1A", sizePt: 12, fill: "EEF2F8", align: "center",
			valign: "middle", colspan: 1, rowspan: 1, covered: false,
		});
		expect(el.cells[1]?.[2]).toEqual({
			text: "", bold: false, italic: false, color: "1A1A1A", sizePt: 12, fill: null, align: "left",
			valign: "middle", colspan: 1, rowspan: 1, covered: false,
		});
	});

	it("K11 table cells are separate objects", () => {
		const el = newTable("e2", t) as unknown as { cells: object[][] };
		expect(el.cells[1]?.[0]).not.toBe(el.cells[1]?.[1]);
		expect(el.cells[1]).not.toBe(el.cells[2]);
	});

	it("K11 a chart is 480 by 320 at 640,180 with the four month bar sample", () => {
		expect(newChart("e3", t)).toEqual({
			id: "e3", type: "chart", x: 640, y: 180, w: 480, h: 320,
			option: {
				grid: { left: 44, right: 16, top: 30, bottom: 30 },
				xAxis: { type: "category", data: ["一月", "二月", "三月", "四月"] },
				yAxis: { type: "value" },
				series: [{ type: "bar", data: [52, 88, 64, 120], itemStyle: { color: "#4D9DE0" } }],
			},
		});
	});

	it("K11 two charts do not share their option", () => {
		const a = newChart("a", t) as unknown as { option: object };
		const b = newChart("b", t) as unknown as { option: object };
		expect(a.option).not.toBe(b.option);
	});
});

describe("what the shape gallery inserts", () => {
	it("K11 a preset shape takes its default size, at 220,240, blue with a thin outline only when it is stroke only", () => {
		expect(newShape("e4", "roundRect")).toEqual({
			id: "e4", type: "shape", shape: "roundRect", x: 220, y: 240, w: 200, h: 120, fill: "4D9DE0", lineColor: null,
			linePt: 1, paras: null, valign: "middle",
		});
		expect(newShape("e5", "heart")).toMatchObject({ w: 150, h: 140 });
		expect(newShape("e6", "chartPlus")).toMatchObject({ lineColor: "2E6DA4" });
	});

	it("K11 a straight line is 260 wide and flat, an elbow line is 120 high, both at 220,300 dark grey", () => {
		expect(newShape("e7", "arrow")).toEqual({
			id: "e7", type: "shape", shape: "arrow", x: 220, y: 300, w: 260, h: 0, flipH: false, flipV: false, lineColor: "333333", linePt: 1.5,
		});
		expect(newShape("e8", "elbowDoubleArrow")).toMatchObject({ w: 260, h: 120 });
	});

	it("K11 an unknown shape key inserts nothing", () => {
		expect(newShape("e9", "noSuchShape")).toBeNull();
		expect(newShape("e9", "constructor")).toBeNull();
	});

	it("K11 the gallery lists the 6 line kinds and 176 preset shapes, each once, and every one can be inserted", () => {
		const g = galleryShapes();
		expect(g.lines).toEqual(Object.keys(LINE_KINDS));
		const keys = g.categories.flatMap((c) => c.keys);
		expect(keys).toHaveLength(176);
		expect(new Set(keys).size).toBe(176);
		for (const k of [...g.lines, ...keys]) expect(newShape("x", k), k).not.toBeNull();
	});

	it("K11 the gallery has the eight categories in PowerPoint order and leaves out custom geometry", () => {
		const g = galleryShapes();
		expect(g.categories.map((c) => c.code)).toEqual(["rc", "bs", "ar", "eq", "fl", "st", "cl", "ab"]);
		expect(g.categories.flatMap((c) => c.keys)).not.toContain("custGeom");
		expect(g.categories[0]?.keys.slice(0, 3)).toEqual(["rect", "roundRect", "snip1Rect"]);
		for (const c of g.categories) for (const k of c.keys) expect(SHAPES[k]?.cat).toBe(c.code);
	});
});

describe("duplicating and removing", () => {
	const els = (): PageElement[] => [
		{ id: "a", type: "shape", shape: "rect", x: 10, y: 20, w: 5, h: 5, paras: [{ runs: [{ text: "k" }] }] },
		{ id: "b", type: "shape", shape: "rect", x: 30, y: 40, w: 5, h: 5 },
	];

	it("K10 a copy has a new id, sits 16 px down and right, and shares nothing with the original", () => {
		const src = els();
		const [cp] = duplicateElements(src.slice(0, 1), one("n1"));
		expect(cp).toMatchObject({ id: "n1", x: 26, y: 36, shape: "rect" });
		expect(src[0]).toMatchObject({ id: "a", x: 10, y: 20 });
		expect((cp as unknown as { paras: object[] }).paras).not.toBe((src[0] as unknown as { paras: object[] }).paras);
	});

	it("K10 copies come out in the order of the originals, each with its own id", () => {
		let n = 0;
		const copies = duplicateElements(els(), () => `n${String(++n)}`);
		expect(copies.map((c) => [c.id, c.x, c.y])).toEqual([["n1", 26, 36], ["n2", 46, 56]]);
	});

	it("K10 removing takes the listed ids out of the same array and leaves the rest in order", () => {
		const list = els();
		removeElements(list, ["a"]);
		expect(list.map((e) => e.id)).toEqual(["b"]);
		removeElements(list, ["nope"]);
		expect(list).toHaveLength(1);
	});
});
