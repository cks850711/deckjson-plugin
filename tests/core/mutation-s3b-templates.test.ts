/* Tests added after the stage 3b mutation run: what each template page holds (K39). */
import { describe, expect, it } from "vitest";
import { TEMPLATES, templatePage } from "../../src/core/model/templates";
import type { Page } from "../../src/core/model/types";

const t = (key: string): string => key;
let n = 0;
const ids = (): string => `e${String(++n)}`;
const build = (name: string): Page => {
	const spec = TEMPLATES.find((s) => s.name === name);
	if (!spec) throw new Error(`no template ${name}`);
	return templatePage(spec, "pg", t, ids);
};
interface Flat {
	role: unknown;
	box: unknown[];
	text: string;
	sizePt: unknown;
	bold: unknown;
	color: unknown;
	align: unknown;
}
/** Every text box of the page as one flat record, in order. */
const flat = (p: Page): Flat[] =>
	p.elements
		.map((e) => e as unknown as Record<string, unknown>)
		.filter((e) => e.type === "text")
		.map((e) => {
			const paras = e.paras as { align: string; runs: Record<string, unknown>[] }[];
			const r = paras[0]?.runs[0] ?? {};
			return { role: e.role, box: [e.x, e.y, e.w, e.h], text: paras.map((q) => q.runs.map((x) => String(x.text)).join("")).join("\n"), sizePt: r.sizePt, bold: r.bold, color: r.color, align: paras[0]?.align };
		});

describe("every text box of every template", () => {
	it("S3b-mut K39 the title page", () => {
		expect(flat(build("標題頁"))).toEqual([
			{ role: "title", box: [140, 250, 1000, 90], text: "簡報標題", sizePt: 44, bold: true, color: "1A1A1A", align: "center" },
			{ role: "caption", box: [140, 360, 1000, 50], text: "副標題 ／ 講者 ／ 日期", sizePt: 22, bold: false, color: "666666", align: "center" },
		]);
	});

	it("S3b-mut K39 the title and body page", () => {
		expect(flat(build("標題＋內文"))).toEqual([
			{ role: "title", box: [80, 60, 1120, 70], text: "章節標題", sizePt: 32, bold: true, color: "1A1A1A", align: "left" },
			{ role: "body", box: [80, 160, 1120, 480], text: "• 內文重點一\n• 內文重點二\n• 內文重點三", sizePt: 22, bold: false, color: "1A1A1A", align: "left" },
		]);
	});

	it("S3b-mut K39 the two column page", () => {
		expect(flat(build("兩欄"))).toEqual([
			{ role: "title", box: [80, 60, 1120, 70], text: "章節標題", sizePt: 32, bold: true, color: "1A1A1A", align: "left" },
			{ role: "body", box: [80, 160, 540, 480], text: "左欄內容", sizePt: 20, bold: false, color: "1A1A1A", align: "left" },
			{ role: "body", box: [660, 160, 540, 480], text: "右欄內容", sizePt: 20, bold: false, color: "1A1A1A", align: "left" },
		]);
	});

	it("S3b-mut K39 the chart page", () => {
		expect(flat(build("圖表頁"))).toEqual([{ role: "title", box: [80, 60, 1120, 70], text: "數據標題", sizePt: 32, bold: true, color: "1A1A1A", align: "left" }]);
	});

	it("S3b-mut K39 the section divider has a dark background, a light number and a white title", () => {
		const page = build("章節分隔");
		expect((page as unknown as { bg: string }).bg).toBe("2A3A4A");
		expect(flat(page)).toEqual([
			{ role: "caption", box: [140, 300, 1000, 60], text: "01", sizePt: 40, bold: true, color: "8AB4D8", align: "left" },
			{ role: "title", box: [140, 360, 1000, 90], text: "章節名稱", sizePt: 40, bold: true, color: "FFFFFF", align: "left" },
		]);
	});

	it("S3b-mut K39 the other templates keep the page's white background", () => {
		for (const name of ["標題頁", "標題＋內文", "兩欄", "圖表頁"]) expect((build(name) as unknown as { bg: string }).bg).toBe("FFFFFF");
	});
});
