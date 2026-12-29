// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent } from "../../src/editor/help/content";
import { browserParser } from "./help-helpers";

/* K98: the manual is written for someone who uses PowerPoint and does not program. */
browserParser();

type Lang = (typeof HELP_LANGS)[number];
const body = (lang: Lang, html = helpContent(lang).html): HTMLElement => new DOMParser().parseFromString(html, "text/html").body;
/** The paragraphs and list items in reading order. */
const blocks = (lang: Lang): string[] => Array.from(body(lang).querySelectorAll("p, li")).map((n) => n.textContent ?? "");

/** Internal words; field names set as code are left out, the sentence around them says what they are. */
const INTERNAL = [/autofit/i, /PptxGenJS/i, /placeholder/i, /OOXML/i, /\bruns?\b/i, /JSON id/i, /佔位(?!符)/];

/** Names that stay, each with what its first paragraph must say about it. */
const EXPLAINED: Readonly<Record<Lang, readonly (readonly [RegExp, RegExp])[]>> = {
	zh: [
		[/\bvault\b/, /vault（[^）]*資料夾/],
		[/ECharts/, /ECharts（[^）]*圖表工具/],
		[/JSON/, /JSON（[^）]*文字格式/],
		[/\bids?\b/, /編號（id[，）]/],
		[/base64/, /一長串文字（base64）/],
		[/Morph/, /Morph（[^）]*轉場/],
	],
	en: [
		[/\bvault\b/i, /vault \([^)]*folder/i],
		[/ECharts/, /ECharts \([^)]*chart library/i],
		[/JSON/, /JSON \([^)]*text format/i],
		[/\bids?\b/, /ids? \([^)]*name/i],
		[/base64/, /long string[^()]*\(base64\)/i],
		[/Morph/, /Morph \([^)]*transition/i],
	],
};

describe("K98 the manual for people who do not program", () => {
	it.each(HELP_LANGS)("K98 the %s manual has no internal words", (lang) => {
		const text = body(lang, helpContent(lang).html.replace(/<code>[\s\S]*?<\/code>/g, "")).textContent ?? "";
		expect(INTERNAL.filter((re) => re.test(text)).map(String)).toEqual([]);
	});

	it.each(HELP_LANGS)("K98 the %s manual explains each name where it first appears", (lang) => {
		const list = blocks(lang);
		const bare = EXPLAINED[lang].filter(([name, says]) => !says.test(list.find((t) => name.test(t)) ?? "")).map(([name]) => String(name));
		expect(bare).toEqual([]);
	});

	it.each(HELP_LANGS)("K98 the %s manual says to send the exported file, and that copying slides is only for merging", (lang) => {
		const list = blocks(lang);
		const send = list.findIndex((t) => (lang === "zh" ? /直接把匯出的 \.pptx 檔傳給/ : /send the exported \.pptx file/i).test(t));
		const merge = list.findIndex((t) => (lang === "zh" ? /只有要併進另一份簡報時，才需要複製/ : /only need to copy slides when [^.:]*another presentation/i).test(t));
		expect(send).toBeGreaterThan(-1);
		expect(merge).toBeGreaterThan(send);
	});

	/* The shape editor's panel cannot be moved; the Edit chart window can. */
	it.each(HELP_LANGS)("K98 the %s manual does not say the shape editor can be dragged away", (lang) => {
		const heads = Array.from(body(lang).querySelectorAll("h4"));
		const head = heads.find((h) => h.textContent === (lang === "zh" ? "圖形編輯器" : "Shape editor"));
		const list = head?.nextElementSibling?.textContent ?? "";
		expect(list.length).toBeGreaterThan(40);
		expect(list).not.toMatch(lang === "zh" ? /拖標題列/ : /title bar/i);
	});
});
