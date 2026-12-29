// Unit tests for the pure pieces of the pptx export: run options, table cell lines, the XML
// post-processing and the native chart mapping. The whole package is checked against the reference
// implementation by the comparison harness (X01, npm run compare:export).
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { cellRunsPptx, parasToPptx } from "../../src/core/export/runs";
import { mergeDeadRows } from "../../src/core/export/table";
import { dedupeParaProps, dedupeShapeIds, fixTableFrames, patchFonts, transitionXml } from "../../src/core/export/xml";
import type { Paragraph, TableCell } from "../../src/core/model/types";

const cell = (extra: Partial<TableCell>): TableCell => ({
	text: "", bold: false, italic: false, color: "1A1A1A", sizePt: 12, fill: null, align: "left", valign: "middle",
	colspan: 1, rowspan: 1, covered: false, ...extra,
});

describe("X01 table cell lines", () => {
	it("X01 splits runs at line breaks so only the last run of each line ends the paragraph", () => {
		const out = cellRunsPptx(cell({ runs: [{ text: "Iron oxide\nFe" }, { text: "3", sub: true }, { text: "O" }] }));
		expect(out.map((r) => r.text)).toEqual(["Iron oxide", "Fe", "3", "O"]);
		expect(out.map((r) => !!r.options.breakLine)).toEqual([true, false, false, false]);
		expect(out[2]?.options.subscript).toBe(true);
	});

	it("X01 treats \\r\\n as one break, keeps empty lines and drops a single trailing break", () => {
		const out = cellRunsPptx(cell({ runs: [{ text: "a\r\n\r\nb\n" }] }));
		expect(out.map((r) => r.text)).toEqual(["a", "", "b"]);
		expect(out.map((r) => !!r.options.breakLine)).toEqual([true, true, false]);
	});

	it("X01 gives every run its own options object", () => {
		const out = cellRunsPptx(cell({ runs: [{ text: "x" }, { text: "y" }] }));
		expect(out[0]?.options).not.toBe(out[1]?.options);
	});
});

describe("X01 paragraphs", () => {
	const paras = (list: Partial<Paragraph>[]): Paragraph[] => list.map((p) => ({ runs: [{ text: "t", sizePt: 20 }], ...p }));

	it("X01 puts paragraph options on the first run and the break on the last", () => {
		const out = parasToPptx({ paras: [{ runs: [{ text: "a", sizePt: 10 }, { text: "b", sizePt: 30 }], align: "center" }], lineSpacing: 1.5 });
		expect(out[0]?.options.lineSpacing).toBe(45);
		expect("lineSpacing" in (out[1]?.options ?? {})).toBe(false);
		expect(out.map((r) => r.options.breakLine)).toEqual([false, true]);
		expect(out.map((r) => r.options.align)).toEqual(["center", "center"]);
	});

	it("X01 writes the start of the numbering run on each numbered paragraph", () => {
		const out = parasToPptx({ paras: paras([{ bullet: { type: "number", level: 0, startAt: 3 } }, { bullet: { type: "number", level: 0 } }]) });
		const bullets = out.map((r) => r.options.bullet as { startAt?: number } | undefined);
		expect(bullets.map((b) => b?.startAt)).toEqual([3, 3]);
	});

	it("X01 writes one empty 18 pt run for a box without paragraphs", () => {
		expect(parasToPptx({ paras: [] })).toEqual([{ text: "", options: { fontSize: 18 } }]);
	});
});

describe("X01 package XML fixes", () => {
	it("X01 keeps only the first paragraph properties of a paragraph", () => {
		const pPr = (a: string): string => `<a:pPr algn="${a}"><a:lnSpc><a:spcPts val="1"/></a:lnSpc></a:pPr>`;
		const s = `<a:p>${pPr("l")}<a:r><a:t>a</a:t></a:r>${pPr("r")}<a:r><a:t>b</a:t></a:r><a:pPr algn="c"/></a:p>`;
		expect(dedupeParaProps(s)).toBe(`<a:p>${pPr("l")}<a:r><a:t>a</a:t></a:r><a:r><a:t>b</a:t></a:r></a:p>`);
	});

	it("X01 matches the reference: a self-closing first pPr swallows the next pair, which then stays", () => {
		const s = '<a:p><a:pPr algn="l"/><a:r/><a:pPr algn="r"></a:pPr><a:r/></a:p>';
		expect(dedupeParaProps(s)).toBe(s);
	});

	it("X01 renumbers repeated shape ids above the highest id", () => {
		const s = '<p:cNvPr id="2" name="a"/><p:cNvPr id="5" name="b"/><p:cNvPr id="2" name="c"/>';
		expect(dedupeShapeIds(s)).toBe('<p:cNvPr id="2" name="a"/><p:cNvPr id="5" name="b"/><p:cNvPr id="6" name="c"/>');
	});

	it("X01 sizes a table frame to the sum of its columns and rows", () => {
		const s = '<p:graphicFrame><a:ext cx="1" cy="1"/><a:tbl><a:gridCol w="10"/><a:gridCol w="20"/><a:tr h="7"></a:tr><a:tr h="8"></a:tr></a:tbl></p:graphicFrame>';
		expect(fixTableFrames(s)).toContain('<a:ext cx="30" cy="15"/>');
	});

	it("X01 writes the deck fonts and language into every run property", () => {
		const fonts = { ea: "EA", latin: "LT", tableLatin: "TL" };
		const s = patchFonts('<a:rPr lang="en-US" b="1"/><a:rPr><a:latin typeface="Own"/></a:rPr>', "LT", "locked", fonts, "zh-TW");
		expect(s).toBe(
			'<a:rPr lang="zh-TW" b="1"><a:latin typeface="LT"/><a:ea typeface="EA"/><a:cs typeface="LT"/></a:rPr>' +
				'<a:rPr lang="zh-TW"><a:latin typeface="Own"/><a:ea typeface="Own"/><a:cs typeface="Own"/></a:rPr>',
		);
		expect(patchFonts("<a:endParaRPr/>", "LT", "inherit", fonts, "en")).toBe(
			'<a:endParaRPr lang="en"><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:endParaRPr>',
		);
	});

	it("X01 writes known transitions only, with the morph duration clamped", () => {
		expect(transitionXml({ type: "constructor" })).toBe("");
		expect(transitionXml({ type: "fade" })).toBe('<p:transition spd="med"><p:fade/></p:transition>');
		expect(transitionXml({ type: "morph", dur: 50000 })).toContain('p14:dur="10000"');
	});
});

describe("X01 native chart mapping", () => {
	const zh = exportLabelsFor("zh-TW");

	it("X01 maps a pie with an inner radius to a doughnut with per-item colors", () => {
		const m = nativeMap({ series: [{ type: "pie", radius: ["40%", "70%"], data: [{ name: "A", value: 1, itemStyle: { color: "#f00" } }, 2] }] }, zh);
		expect(m.ok && m.type).toBe("doughnut");
		if (!m.ok) return;
		expect(m.data[0]?.labels).toEqual(["A", "項目 2"]);
		expect(m.opts.chartColors).toEqual(["FF0000", "5470C6"]);
		expect(m.opts.holeSize).toBe(57);
	});

	it("X01 refuses series without a native chart and mixed series types", () => {
		expect(nativeMap({ series: [{ type: "sankey" }] }, zh).ok).toBe(false);
		expect(nativeMap({ xAxis: { type: "category", data: ["a"] }, series: [{ type: "bar" }, { type: "line" }] }, zh).ok).toBe(false);
	});

	it("X01 reports a stacked line chart as a dropped setting", () => {
		const m = nativeMap({ xAxis: { type: "category", data: ["a", "b"] }, series: [{ type: "line", stack: "s", data: [1, "x"] }] }, zh);
		expect(m.ok).toBe(true);
		if (!m.ok) return;
		expect(m.drop).toContain("lineStack");
		expect(m.data[0]?.values).toEqual([1, 0]);
		expect(m.data[0]?.name).toBe("數列 1");
	});
});

describe("X01 table rows covered by a merge", () => {
	it("X01 drops a row covered entirely from above and adds its height to the row above", () => {
		const cells = [[cell({ rowspan: 2 }), cell({})], [cell({ covered: true }), cell({ covered: true })], [cell({}), cell({})]];
		expect(mergeDeadRows(cells, [10, 20, 30])).toEqual({ dead: [false, true, false], rowH: [30, 30] });
	});
});
