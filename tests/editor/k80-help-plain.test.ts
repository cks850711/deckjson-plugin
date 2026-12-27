// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent } from "../../src/editor/help/content";
import { browserParser } from "./help-helpers";
import { cleanUp, click, open, role, wait } from "./snapshot-helpers";

/* K80: the manual is written for people who do not know the file formats, says what the plugin does
 * today, and its pictures shrink with a narrow window. */
cleanUp();
browserParser();

type Lang = (typeof HELP_LANGS)[number];
const textOf = (lang: Lang): string => new DOMParser().parseFromString(helpContent(lang).html, "text/html").body.textContent ?? "";
/** The prose without the field names set as code, which a sentence around them explains. */
const proseOf = (lang: Lang): string => (new DOMParser().parseFromString(helpContent(lang).html.replace(/<code>[\s\S]*?<\/code>/g, ""), "text/html").body.textContent ?? "");

/** Words of the file formats and libraries that a reader cannot be expected to know. */
const JARGON = [/autofit/i, /PptxGenJS/i, /placeholder/i, /OOXML/i, /\bruns?\b/i, /JSON id/i, /html2canvas/i, /custGeom/i, /preset/i];

/** What the manual said that the plugin does not do. */
const OUTDATED: Readonly<Record<Lang, readonly RegExp[]>> = {
	zh: [/搜尋/, /純文字編輯框/, /12\s?pt/, /114 種/, /待插入影片」清單/, /格式刷、複製、本頁 JSON、刪除/, /＋圖片|＋形狀/],
	en: [/\bsearch/i, /plain-text (edit )?box/i, /\b12\s?pt\b/, /\b114\b/, /list pops up/i, /format painter, duplicate, slide JSON, delete/i, /＋ (Image|Shape)/],
};

describe("K80 the manual in plain words", () => {
	it.each(HELP_LANGS)("K80 the %s manual has none of the format and library words", (lang) => {
		const text = proseOf(lang);
		expect(JARGON.filter((re) => re.test(text)).map(String)).toEqual([]);
	});

	it.each(HELP_LANGS)("K80 the %s manual says what Morph does", (lang) => {
		expect(textOf(lang)).toMatch(lang === "zh" ? /Morph（[^）]*平順/ : /Morph \([^)]*smoothly/i);
	});

	it.each(HELP_LANGS)("K80 the %s manual leads with sending the exported file, before copying slides", (lang) => {
		const text = textOf(lang);
		const send = text.search(lang === "zh" ? /直接把匯出的 \.pptx 檔傳給/ : /send the exported \.pptx file/i);
		const copy = text.search(lang === "zh" ? /整頁複製到/ : /copy whole slides into/i);
		expect(send).toBeGreaterThan(-1);
		expect(copy).toBeGreaterThan(send);
	});

	it.each(HELP_LANGS)("K80 the %s manual has no claim the plugin does not keep", (lang) => {
		const text = textOf(lang);
		expect(OUTDATED[lang].filter((re) => re.test(text)).map(String)).toEqual([]);
	});

	it.each(HELP_LANGS)("K80 the %s manual names the size pasted tables get and where a merged deck goes", (lang) => {
		const text = textOf(lang);
		expect(text).toContain("10.5");
		expect(text).toMatch(lang === "zh" ? /插在目前這一頁的後面/ : /after the current slide/i);
	});
});

const realObserver = window.ResizeObserver;
afterEach(() => {
	window.ResizeObserver = realObserver;
});

describe("K80 help pictures in a narrow window", () => {
	it("K80 a picture is never wider than its column, and keeps its shape", async () => {
		const css = readFileSync("src/editor/editor.css", "utf8");
		expect(/\.dje-help-fig \{[^}]*max-width: 100%;/.test(css)).toBe(true);
		const h = await open();
		click(role(h.root, "help-open"));
		await wait();
		const box = h.root.querySelector<HTMLElement>(".dje-help-fig") as HTMLElement;
		expect(box.style.aspectRatio).not.toBe("");
		expect(box.style.height).toBe("");
	});

	it("K80 the drawing inside a narrowed picture is scaled down with it", async () => {
		const watched: { run: ResizeObserverCallback; nodes: Element[] }[] = [];
		window.ResizeObserver = class {
			private readonly entry: (typeof watched)[number];
			constructor(run: ResizeObserverCallback) {
				this.entry = { run, nodes: [] };
				watched.push(this.entry);
			}
			observe(n: Element): void {
				this.entry.nodes.push(n);
			}
			unobserve(): void {}
			disconnect(): void {}
		};
		const h = await open();
		click(role(h.root, "help-open"));
		await wait();
		const box = h.root.querySelector<HTMLElement>(".dje-help-fig") as HTMLElement;
		const stage = box.querySelector<HTMLElement>(".dje-help-stage") as HTMLElement;
		const scale = (): number => Number(/scale\(([\d.]+)\)/.exec(stage.style.transform)?.[1]);
		const full = scale();
		const watch = watched.find((w) => w.nodes.includes(box));
		expect(watch).toBeDefined();
		Object.defineProperty(box, "clientWidth", { configurable: true, value: 210 });
		watch?.run([{ target: box } as unknown as ResizeObserverEntry], null as unknown as ResizeObserver);
		expect(scale()).toBeCloseTo(full / 2, 5);
	});
});
