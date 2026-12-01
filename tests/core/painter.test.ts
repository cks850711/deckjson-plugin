import { describe, expect, it } from "vitest";
import { applyStyle, extractStyle } from "../../src/core/model/painter";
import type { PageElement } from "../../src/core/model/types";

type Rec = Record<string, unknown>;
const as = (o: Rec): PageElement => o as unknown as PageElement;
const rec = (o: PageElement): Rec => o as unknown as Rec;

const source = (): PageElement =>
	as({
		id: "a", type: "text", x: 1, y: 2, w: 300, h: 60, fill: "112233", lineColor: "FF0000", linePt: 2, dash: "dash", opacity: 80, valign: "middle", inset: 8,
		shadow: { blur: 4, offset: 3, angle: 45, color: "000000", opacity: 50 },
		paras: [{ align: "center", runs: [{ text: "Hi", bold: true, italic: true, color: "CC0000", sizePt: 28, underline: true, highlight: "FFFF00", charSpacing: 2, link: { url: "x" } }, { text: " there", sizePt: 12 }] }],
	});
const plain = (): PageElement =>
	as({ id: "b", type: "text", x: 10, y: 20, w: 200, h: 40, nowrap: true, strikeless: 1, paras: [{ align: "left", runs: [{ text: "Target", sizePt: 18, strike: true, link: { url: "keep" } }] }] });

describe("K28 the style a source gives", () => {
	it("K28 a text box gives the style of its first run, its paragraph and its box, but not its link", () => {
		const s = extractStyle(source());
		expect(s.run).toMatchObject({ bold: true, italic: true, color: "CC0000", sizePt: 28, underline: true, highlight: "FFFF00", charSpacing: 2, strike: null });
		expect(s.run && "link" in s.run).toBe(false);
		expect([s.align, s.valign, s.inset, s.nowrap, s.fill, s.lineColor, s.linePt, s.dash, s.opacity]).toEqual(["center", "middle", 8, false, "112233", "FF0000", 2, "dash", 80]);
		expect(s.shadow).toEqual({ blur: 4, offset: 3, angle: 45, color: "000000", opacity: 50 });
	});

	it("K28 the style is a copy: changing the source afterwards does not change it", () => {
		const src = source();
		const s = extractStyle(src);
		(rec(src).shadow as Rec).blur = 99;
		expect(s.shadow?.blur).toBe(4);
	});

	it("K28 a line has no fill and no text style; a picture has only opacity and shadow", () => {
		const line = extractStyle(as({ id: "l", type: "shape", shape: "line", x: 0, y: 0, w: 10, h: 0, lineColor: "0000FF", linePt: 3, dash: "lgDash" }));
		expect("fill" in line).toBe(false);
		expect(line.run).toBeUndefined();
		expect([line.lineColor, line.linePt, line.dash]).toEqual(["0000FF", 3, "lgDash"]);
		const pic = extractStyle(as({ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: "d", opacity: 60 }));
		expect(pic).toMatchObject({ opacity: 60, shadow: null, dash: null });
		expect("lineColor" in pic).toBe(false);
	});

	it("K28 a table gives its border and the look of its first cell", () => {
		const cells = [[{ text: "a", bold: true, italic: true, color: "0000FF", sizePt: 16 }, { text: "b" }]];
		const s = extractStyle(as({ id: "t", type: "table", x: 0, y: 0, colW: [10, 10], rowH: [10], cells, border: { pt: 2, color: "FF0000" } }));
		expect(s.border).toEqual({ pt: 2, color: "FF0000" });
		expect(s.cell).toEqual({ bold: true, italic: true, color: "0000FF", sizePt: 16 });
	});
});

describe("K28 painting a target", () => {
	it("K28 every run of the target takes the style, the old options go, the link stays, the text does not change", () => {
		const t = plain();
		applyStyle(t, extractStyle(source()));
		const run = (rec(t).paras as { align: string; runs: Rec[] }[])[0];
		expect(run?.align).toBe("center");
		expect(run?.runs[0]).toMatchObject({ text: "Target", bold: true, italic: true, color: "CC0000", sizePt: 28, underline: true, highlight: "FFFF00", link: { url: "keep" } });
		expect(run?.runs[0] && "strike" in run.runs[0]).toBe(false);
		expect(rec(t)).toMatchObject({ x: 10, y: 20, w: 200, h: 40, fill: "112233", lineColor: "FF0000", linePt: 2, dash: "dash", valign: "middle", inset: 8, opacity: 80 });
		expect("nowrap" in rec(t)).toBe(false);
	});

	it("K28 a source without shadow, opacity, dash or inset clears them on the target", () => {
		const t = as({ id: "t", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, opacity: 50, dash: "dot", inset: 4, shadow: { blur: 1, offset: 1, angle: 0, color: "000000", opacity: 50 }, paras: [{ align: "left", runs: [{ text: "x" }] }] });
		applyStyle(t, extractStyle(as({ id: "s", type: "text", x: 0, y: 0, w: 10, h: 10, fill: "AA0000", paras: [{ runs: [{ text: "y" }] }] })));
		const o = rec(t);
		expect("shadow" in o).toBe(false);
		expect(o.opacity).toBeUndefined();
		expect("dash" in o).toBe(false);
		expect("inset" in o).toBe(false);
		expect(o.fill).toBe("AA0000");
	});

	it("K28 a shape without text paints fill and outline and leaves the text of a target alone", () => {
		const t = as({ id: "t", type: "shape", shape: "roundRect", x: 0, y: 0, w: 10, h: 10, paras: [{ align: "right", runs: [{ text: "keep", sizePt: 9, bold: true }] }] });
		applyStyle(t, extractStyle(as({ id: "s", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, fill: "00AA00", lineColor: "FFFF00", linePt: 4 })));
		const o = rec(t);
		expect(o).toMatchObject({ fill: "00AA00", lineColor: "FFFF00", linePt: 4 });
		expect((o.paras as { align: string; runs: Rec[] }[])[0]).toMatchObject({ align: "right", runs: [{ text: "keep", sizePt: 9, bold: true }] });
	});

	it("K28 a line keeps its own ends and takes colour, width and dash; a picture takes only opacity and shadow", () => {
		const line = as({ id: "l", type: "shape", shape: "line", x: 5, y: 5, w: 100, h: 0, flipH: true, lineColor: "000000", linePt: 1 });
		applyStyle(line, extractStyle(source()));
		expect(rec(line)).toMatchObject({ lineColor: "FF0000", linePt: 2, dash: "dash", flipH: true, w: 100 });
		expect("fill" in rec(line)).toBe(false);
		const pic = as({ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: "d" });
		applyStyle(pic, extractStyle(source()));
		expect(Object.keys(rec(pic)).sort()).toEqual(["dataUrl", "h", "id", "opacity", "shadow", "type", "w", "x", "y"]);
	});

	it("K28 a table takes the border and the text look on every cell, and keeps its text", () => {
		const cell = (text: string) => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 12 });
		const t = as({ id: "t", type: "table", x: 0, y: 0, colW: [10, 10], rowH: [10, 10], border: null, cells: [[cell("a"), cell("b")], [cell("c"), cell("d")]] });
		applyStyle(t, { opacity: undefined, shadow: null, dash: null, border: { pt: 3, color: "AA0000" }, cell: { bold: true, italic: true, color: "0000FF", sizePt: 16 } });
		const o = rec(t) as { border: unknown; cells: Rec[][] };
		expect(o.border).toEqual({ pt: 3, color: "AA0000" });
		expect(o.cells.flat().map((c) => [c.text, c.bold, c.italic, c.color, c.sizePt])).toEqual([["a", true, true, "0000FF", 16], ["b", true, true, "0000FF", 16], ["c", true, true, "0000FF", 16], ["d", true, true, "0000FF", 16]]);
	});
});
