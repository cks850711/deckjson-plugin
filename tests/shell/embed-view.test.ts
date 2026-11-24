// @vitest-environment happy-dom
import { getInstanceByDom } from "echarts/dist/echarts.esm.min.mjs";
import { afterEach, describe, expect, it } from "vitest";
import { parseEmbedTarget, type SizeAlias } from "../../src/core/embed-target";
import { deckFromBytes, deckToBytes } from "../../src/core/io/container";
import { EmbedView } from "../../src/shell/embed-view";
import { stringsFor } from "../../src/shell/i18n";
import { installFakeCanvas } from "../core/render-dom";

// What an embed shows, drawn in a test DOM: the page the link names, inside a shadow root.

installFakeCanvas();

type Rec = Record<string, unknown>;

const text = (n: number): Rec => ({ id: `t${n}`, type: "text", x: 0, y: 0, w: 300, h: 40, text: `page ${n}` });
const FIVE_PAGES: Rec = { format: "deckjson", version: 1, pages: [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, elements: [text(n)] })) };
const CHART: Rec = { id: "c1", type: "chart", x: 0, y: 100, w: 400, h: 300, option: { animation: false, xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1] }] } };

function makeView(alias: SizeAlias = {}, lang = "en"): { parent: HTMLElement; view: EmbedView } {
	const parent = document.body.appendChild(document.createElement("div"));
	const view = new EmbedView(parent, { idPrefix: "t", lang, strings: stringsFor(lang), sizeAlias: () => alias, math: () => () => undefined });
	return { parent, view };
}

function shadowOf(view: EmbedView): ShadowRoot {
	const s = view.host.shadowRoot;
	if (!s) throw new Error("no shadow root");
	return s;
}

function byDataId(root: ParentNode, id: string): HTMLElement | null {
	return Array.from(root.querySelectorAll<HTMLElement>("[data-id]")).find((n) => n.dataset.id === id) ?? null;
}

const visible = (el: Element | null): boolean => !!el && !(el as HTMLElement).hidden;

afterEach(() => {
	document.body.replaceChildren();
});

describe("E06 the embed shows the page its link names", () => {
	it("E06 a 5-page deck read from a .deck file shows page 3 for #page=3, #p3 and #3", async () => {
		const bytes = await deckToBytes(FIVE_PAGES);
		for (const subpath of ["#page=3", "#p3", "#3", "#P3"]) {
			const { view } = makeView();
			await view.show(await deckFromBytes(bytes), parseEmbedTarget(subpath).page);
			const shadow = shadowOf(view);
			expect(byDataId(shadow, "t3")?.textContent, subpath).toBe("page 3");
			expect(byDataId(shadow, "t1")).toBeNull();
			expect(visible(shadow.querySelector(".note"))).toBe(false);
		}
	});

	it("E06 a page the deck does not have shows page 1 with a note", async () => {
		const { view } = makeView({}, "zh-TW");
		await view.show(FIVE_PAGES, 9);
		const shadow = shadowOf(view);
		expect(byDataId(shadow, "t1")?.textContent).toBe("page 1");
		const note = shadow.querySelector(".note");
		expect(visible(note)).toBe(true);
		expect(note?.textContent).toBe(stringsFor("zh-TW").pageMissing(9, 5));
	});
});

describe("E07 the embed and the note keep their styles apart", () => {
	it("E07 the slide is drawn inside the shadow root, nothing of it in the note", async () => {
		const { parent, view } = makeView();
		await view.show(FIVE_PAGES, 1);
		expect(parent.querySelectorAll("[data-id]").length).toBe(0);
		expect(parent.querySelector(".deckjson-slide")).toBeNull();
		expect(shadowOf(view).querySelector(".deckjson-slide")).not.toBeNull();
	});

	it("E07 the slide and frame rules are adopted by the shadow root, not by the document", async () => {
		const { view } = makeView();
		await view.show(FIVE_PAGES, 1);
		const selectors = (sheets: readonly CSSStyleSheet[]): string[] =>
			sheets.flatMap((s) => Array.from(s.cssRules)).map((r) => (r as CSSStyleRule).selectorText ?? "").filter(Boolean);
		const inShadow = selectors(shadowOf(view).adoptedStyleSheets);
		expect(inShadow.some((s) => s.startsWith(".deckjson-slide"))).toBe(true);
		expect(inShadow).toContain(".frame");
		// The document only gets @font-face rules (fonts cannot be declared inside a shadow root).
		expect(selectors(document.adoptedStyleSheets)).toEqual([]);
	});

	it("E07 the shadow root's top element resets everything it would inherit from the note", () => {
		const { view } = makeView();
		const rules = shadowOf(view).adoptedStyleSheets.flatMap((s) => Array.from(s.cssRules)) as CSSStyleRule[];
		const root = rules.find((r) => r.selectorText === ".root");
		expect(root?.style.getPropertyValue("all")).toBe("initial");
	});

	it("E07 two embeds on one page share one frame stylesheet and keep separate shadow roots", () => {
		const a = makeView().view;
		const b = makeView().view;
		expect(shadowOf(a)).not.toBe(shadowOf(b));
		expect(shadowOf(a).adoptedStyleSheets[0]).toBe(shadowOf(b).adoptedStyleSheets[0]);
	});
});

describe("E01 placeholder, scale and errors", () => {
	it("E01 a placeholder holds the place until the slide is drawn", async () => {
		const { view } = makeView();
		const shadow = shadowOf(view);
		expect(visible(shadow.querySelector(".placeholder"))).toBe(true);
		expect(visible(shadow.querySelector(".frame"))).toBe(false);
		await view.show(FIVE_PAGES, 1);
		expect(visible(shadow.querySelector(".placeholder"))).toBe(false);
		expect(visible(shadow.querySelector(".frame"))).toBe(true);
	});

	it("E01 the frame is scaled to the size alias", async () => {
		const { view } = makeView({ width: 640 });
		await view.show(FIVE_PAGES, 1);
		const frame = shadowOf(view).querySelector<HTMLElement>(".frame");
		expect(frame?.style.getPropertyValue("--deckjson-frame-w")).toBe("640px");
		expect(frame?.style.getPropertyValue("--deckjson-frame-h")).toBe("360px");
		expect(frame?.style.getPropertyValue("--deckjson-scale")).toBe("0.5");
	});

	it("E01 a deck that cannot be opened shows a message in place of the slide", async () => {
		const { view } = makeView();
		await expect(view.show({ pages: [] }, 1)).rejects.toThrow();
		view.showError("Not a valid deck");
		const shadow = shadowOf(view);
		const error = shadow.querySelector(".error");
		expect(visible(error)).toBe(true);
		expect(error?.textContent).toBe("Cannot show this deck: Not a valid deck");
		expect(visible(shadow.querySelector(".placeholder"))).toBe(false);
		expect(visible(shadow.querySelector(".frame"))).toBe(false);
	});

	it("E01 a later successful draw replaces the message", async () => {
		const { view } = makeView();
		view.showError("x");
		await view.show(FIVE_PAGES, 2);
		const shadow = shadowOf(view);
		expect(visible(shadow.querySelector(".error"))).toBe(false);
		expect(byDataId(shadow, "t2")?.textContent).toBe("page 2");
	});
});

describe("E05 clearing an embed", () => {
	it("E05 clear disposes the slide's charts and removes the embed's element", async () => {
		const { parent, view } = makeView();
		await view.show({ pages: [{ id: "p1", elements: [text(1), CHART] }] }, 1);
		const container = byDataId(shadowOf(view), "c1")?.querySelector<HTMLElement>("[_echarts_instance_]") as HTMLElement;
		const chart = getInstanceByDom(container);
		expect(chart).toBeDefined();
		expect(chart?.isDisposed()).toBeFalsy();
		view.clear();
		expect(chart?.isDisposed()).toBe(true);
		expect(parent.childNodes.length).toBe(0);
	});
});

describe("embed strings", () => {
	it("E06 the language follows Obsidian: zh codes get Chinese, others English", () => {
		expect(stringsFor("zh-TW").failed("x")).toBe("無法顯示這份簡報：x");
		expect(stringsFor("zh").failed("x")).toBe("無法顯示這份簡報：x");
		expect(stringsFor("en").failed("x")).toBe("Cannot show this deck: x");
		expect(stringsFor("fr").pageMissing(7, 2)).toBe("Page 7 does not exist (the deck has 2); showing page 1.");
	});
});
