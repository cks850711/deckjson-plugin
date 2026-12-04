/* The template library (K39): the five layout pages the page panel can insert. Like the other
 * inserts they follow the reference implementation exactly: the page is written into the deck as
 * it is (not normalized, so it has no `notes`), the text boxes carry a `role` and sizes and places
 * are fixed. */
import { sampleChart } from "./chart";
import type { Translate } from "./insert";
import { newPage } from "./pages";
import { mkParas } from "./text";
import type { Page, PageElement } from "./types";
import type { Rec } from "./util";

interface TextOptions {
	bold?: boolean;
	color?: string;
	align?: string;
}

function textBox(id: string, box: [x: number, y: number, w: number, h: number], text: string, sizePt: number, role: string, o: TextOptions = {}): PageElement {
	const [x, y, w, h] = box;
	const paras = mkParas(text, { sizePt, bold: !!o.bold, color: o.color ?? "1A1A1A", align: o.align ?? "left" });
	return { id, type: "text", x, y, w, h, valign: "top", fill: null, lineColor: null, role, paras };
}

export interface TemplateSpec {
	/** The name in the source language; the page and the library show it through the translator. */
	readonly name: string;
	build(t: Translate, newId: () => string): { bg?: string; elements: PageElement[] };
}

export const TEMPLATES: readonly TemplateSpec[] = [
	{
		name: "標題頁",
		build: (t, id) => ({
			elements: [
				textBox(id(), [140, 250, 1000, 90], t("簡報標題"), 44, "title", { bold: true, align: "center" }),
				textBox(id(), [140, 360, 1000, 50], t("副標題 ／ 講者 ／ 日期"), 22, "caption", { align: "center", color: "666666" }),
			],
		}),
	},
	{
		name: "標題＋內文",
		build: (t, id) => ({
			elements: [
				textBox(id(), [80, 60, 1120, 70], t("章節標題"), 32, "title", { bold: true }),
				textBox(id(), [80, 160, 1120, 480], t("• 內文重點一\n• 內文重點二\n• 內文重點三"), 22, "body"),
			],
		}),
	},
	{
		name: "兩欄",
		build: (t, id) => ({
			elements: [
				textBox(id(), [80, 60, 1120, 70], t("章節標題"), 32, "title", { bold: true }),
				textBox(id(), [80, 160, 540, 480], t("左欄內容"), 20, "body"),
				textBox(id(), [660, 160, 540, 480], t("右欄內容"), 20, "body"),
			],
		}),
	},
	{
		name: "圖表頁",
		build: (t, id) => ({
			elements: [
				textBox(id(), [80, 60, 1120, 70], t("數據標題"), 32, "title", { bold: true }),
				{ id: id(), type: "chart", x: 120, y: 160, w: 1040, h: 480, option: sampleChart([t("一月"), t("二月"), t("三月"), t("四月")]) },
			],
		}),
	},
	{
		name: "章節分隔",
		build: (t, id) => ({
			bg: "2A3A4A",
			elements: [
				textBox(id(), [140, 300, 1000, 60], "01", 40, "caption", { color: "8AB4D8", bold: true }),
				textBox(id(), [140, 360, 1000, 90], t("章節名稱"), 40, "title", { color: "FFFFFF", bold: true }),
			],
		}),
	},
];

/** The page of a template: an empty page (as `newPage()` makes it) with the template's background,
 *  elements and, as its name, the template's name in the interface language. */
export function templatePage(spec: TemplateSpec, pageId: string, t: Translate, newId: () => string): Page {
	const built = spec.build(t, newId);
	const page = newPage(pageId) as unknown as Rec;
	if (built.bg) page.bg = built.bg;
	page.elements = built.elements;
	page.name = t(spec.name);
	return page as unknown as Page;
}
