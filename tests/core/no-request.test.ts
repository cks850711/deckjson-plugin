// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderPage } from "../../src/core/render";
import { fillCss } from "../../src/core/render/shape";
import { byId, deckOf, draw, installFakeCanvas, type Rec } from "./render-dom";

// S01: drawing a foreign deck makes no request. Every src set on an <img> or Image is recorded;
// only data: values are passed on, so a regression never makes the test itself go online.

installFakeCanvas();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const WEB = "https://tracker.example.invalid/p.png";
const OPTS = { idPrefix: "nr", math: () => () => undefined };
const seen: string[] = [];
const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
beforeEach(() => {
	seen.length = 0;
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown {
			return SRC?.get?.call(this);
		},
		set(this: HTMLImageElement, v: unknown) {
			seen.push(String(v));
			if (String(v).startsWith("data:")) SRC?.set?.call(this, v);
		},
	});
});
afterEach(() => {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
});

const styleUrls = (host: Element): string[] =>
	[host, ...Array.from(host.querySelectorAll("*"))].map((n) => n.getAttribute("style") ?? "").filter((s) => /url\(/i.test(s));

describe("S01 page background", () => {
	it.each([WEB, "img/bg.png", "blob:https://tracker.example.invalid/x", "data:text/html,x", " data:image/png;base64,AAAA"])("S01 a page background %j is neither drawn nor decoded", async (bgImage) => {
		const { host } = await draw({ pages: [{ id: "p1", bgImage, elements: [] }] }, OPTS);
		expect(seen).toEqual([]);
		expect(styleUrls(host)).toEqual([]);
	});

	it("S01 an embedded page background is drawn and decoded", async () => {
		const { host } = await draw({ pages: [{ id: "p1", bgImage: PNG, elements: [] }] }, OPTS);
		expect(seen).toEqual([PNG]);
		expect(host.querySelector<HTMLElement>(".deckjson-slide")?.style.backgroundImage).toContain("data:image/png");
	});

	it("S01 a page color carrying url() loads nothing: it is written as background-color, which takes no image", async () => {
		const { host } = await draw({ pages: [{ id: "p1", bg: `FFF url(${WEB})`, elements: [] }] }, OPTS);
		expect(styleUrls(host)).toEqual([]);
		expect(seen).toEqual([]);
	});
});

describe("S01 image elements", () => {
	it("S01 an image element with a web address is drawn without a source and requested nowhere", async () => {
		const { host, result } = await draw(deckOf([{ id: "i1", type: "image", x: 0, y: 0, w: 50, h: 50, dataUrl: WEB }]), OPTS);
		expect(seen).toEqual([]);
		expect(byId(host, "i1")?.querySelector("img")?.hasAttribute("src")).toBe(false);
		expect(result.problems).toEqual([]);
	});
});

describe("S01 text box and table cell fills", () => {
	const textBox = (fill: unknown): Rec => ({ id: "t1", type: "text", x: 0, y: 0, w: 100, h: 40, text: "a", fill });
	const table = (fill: unknown): Rec => ({ id: "tb", type: "table", x: 0, y: 0, colW: [100], rowH: [30], cells: [[{ text: "a", fill }]] });
	const BAD = [`FFF url(${WEB})`, `FFFFFF url(${WEB})`, `url(${WEB})`, `336699;background-image:url(${WEB})`, "FFF", "red", "#12345", "1234567"];

	it.each(BAD)("S01 a fill %j that is not a 6-digit hex color is drawn as no fill", async (fill) => {
		const { host } = await draw(deckOf([textBox(fill), table(fill)]), OPTS);
		expect(styleUrls(host)).toEqual([]);
		expect(byId(host, "t1")?.style.background).toBe("");
		expect(byId(host, "tb")?.querySelector("td")?.style.background).toBe("");
	});

	it("S01 a 6-digit hex fill is still drawn, in either case and with or without #", async () => {
		const { host } = await draw(deckOf([textBox("336699"), table("#abcdef")]), OPTS);
		expect(byId(host, "t1")?.getAttribute("style")).toMatch(/background: (#336699|rgb\(51, 102, 153\))/);
		expect(byId(host, "tb")?.querySelector("td")?.getAttribute("style")).toMatch(/background: (#ABCDEF|rgb\(171, 205, 239\))/i);
	});

	it("S01 fillCss gives #RRGGBB for 6-digit hex and nothing for anything else", () => {
		expect(fillCss("336699")).toBe("#336699");
		expect(fillCss("#abcdef")).toBe("#ABCDEF");
		for (const v of [`FFF url(${WEB})`, "FFF", "red", "", null, undefined, { a: 1 }]) expect(fillCss(v), JSON.stringify(v)).toBe("");
	});
});

describe("S01 chart images", () => {
	// Embedded chart images staying is checked on the option (chart-safe.test.ts): ECharts' load
	// callback fails in happy-dom once an image actually decodes.
	it("S01 a chart whose option points images at web addresses draws without requesting them", async () => {
		const option = {
			xAxis: { type: "value" },
			yAxis: { type: "value" },
			graphic: [{ type: "image", style: { image: `${WEB}?g`, width: 10, height: 10 } }],
			backgroundColor: { image: `${WEB}?bg`, repeat: "repeat" },
			series: [
				{ type: "scatter", symbol: `image://${WEB}?sym`, data: [[1, 1]] },
				{ type: "line", data: [[1, 1], [2, 2]], markLine: { symbol: ["none", `emptyImage://${WEB}?ml`], data: [{ yAxis: 1 }] }, itemStyle: { color: { image: `${WEB}?pat` } } },
			],
		};
		await renderPage(deckOf([{ id: "c1", type: "chart", x: 0, y: 0, w: 300, h: 200, option }]), 0, document.body.appendChild(document.createElement("div")), OPTS);
		expect(seen).toEqual([]);
	}, 15000);
});
