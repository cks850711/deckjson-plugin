import { describe, expect, it } from "vitest";
import { insertPages } from "../../src/core/model/pages";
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
const rec = (v: unknown): Record<string, unknown> => v as Record<string, unknown>;
const els = (p: Page): Record<string, unknown>[] => p.elements.map(rec);
const run = (el: Record<string, unknown>): Record<string, unknown> => (el.paras as { runs: Record<string, unknown>[] }[])[0]?.runs[0] ?? {};

describe("K39 the template library", () => {
	it("K39 there are five templates, in the order of the library", () => {
		expect(TEMPLATES.map((s) => s.name)).toEqual(["標題頁", "標題＋內文", "兩欄", "圖表頁", "章節分隔"]);
	});

	it("K39 a template page is an empty page of the deck's own shape with the template's name, white and without notes", () => {
		const p = rec(build("標題頁"));
		expect(p.id).toBe("pg");
		expect(p.name).toBe("標題頁");
		expect(p.bg).toBe("FFFFFF");
		expect(p.transition).toBeNull();
		expect("notes" in p).toBe(false);
		expect("section" in p).toBe(false);
	});

	it("K39 the title page has a bold centred title and a caption, written with the roles", () => {
		const [title, sub] = els(build("標題頁"));
		expect(title).toMatchObject({ type: "text", role: "title", x: 140, y: 250, w: 1000, h: 90, valign: "top", fill: null, lineColor: null });
		expect(run(title as Record<string, unknown>)).toMatchObject({ text: "簡報標題", sizePt: 44, bold: true, color: "1A1A1A" });
		expect((title?.paras as { align: string }[])[0]?.align).toBe("center");
		expect(sub).toMatchObject({ role: "caption", x: 140, y: 360, h: 50 });
		expect(run(sub as Record<string, unknown>)).toMatchObject({ text: "副標題 ／ 講者 ／ 日期", sizePt: 22, color: "666666" });
	});

	it("K39 the title and body page has the body in three lines", () => {
		const [title, body] = els(build("標題＋內文"));
		expect(title).toMatchObject({ role: "title", x: 80, y: 60, w: 1120, h: 70 });
		expect(body).toMatchObject({ role: "body", x: 80, y: 160, w: 1120, h: 480 });
		expect((body?.paras as unknown[]).length).toBe(3);
	});

	it("K39 the two column page has a title and two bodies side by side", () => {
		const list = els(build("兩欄"));
		expect(list.map((e) => e.role)).toEqual(["title", "body", "body"]);
		expect(list.map((e) => e.x)).toEqual([80, 80, 660]);
	});

	it("K39 the chart page has a title and a chart with the sample option", () => {
		const [title, chart] = els(build("圖表頁"));
		expect(title?.role).toBe("title");
		expect(chart).toMatchObject({ type: "chart", x: 120, y: 160, w: 1040, h: 480 });
		const option = chart?.option as { xAxis: { data: string[] }; series: { data: number[] }[] };
		expect(option.series[0]?.data).toEqual([52, 88, 64, 120]);
		expect(option.xAxis.data).toEqual(["一月", "二月", "三月", "四月"]);
	});

	it("K39 the section divider is dark with a number and a white title", () => {
		const p = build("章節分隔");
		expect(p.bg).toBe("2A3A4A");
		const [num, name] = els(p);
		expect(run(num as Record<string, unknown>)).toMatchObject({ text: "01", color: "8AB4D8", sizePt: 40 });
		expect(run(name as Record<string, unknown>)).toMatchObject({ text: "章節名稱", color: "FFFFFF", bold: true });
		expect(name?.role).toBe("title");
	});

	it("K39 the words go through the translator and the page takes the translated name", () => {
		const spec = TEMPLATES[0];
		if (!spec) throw new Error("no template");
		const page = rec(templatePage(spec, "x", (k) => `<${k}>`, ids));
		expect(page.name).toBe("<標題頁>");
		expect(run(els(page as unknown as Page)[0] as Record<string, unknown>).text).toBe("<簡報標題>");
	});

	it("K39 every element of a page has an id of its own, and two builds never share one", () => {
		const a = els(build("兩欄")).map((e) => e.id);
		const b = els(build("兩欄")).map((e) => e.id);
		expect(new Set([...a, ...b]).size).toBe(6);
	});

	it("K39 pages are put right after the page at the index, in order", () => {
		const mk = (id: string): Page => ({ id }) as unknown as Page;
		const list = [mk("a"), mk("b"), mk("c")];
		insertPages(list, 0, [mk("x"), mk("y")]);
		expect(list.map((p) => p.id)).toEqual(["a", "x", "y", "b", "c"]);
		insertPages(list, 4, [mk("z")]);
		expect(list.map((p) => p.id)).toEqual(["a", "x", "y", "b", "c", "z"]);
	});
});
