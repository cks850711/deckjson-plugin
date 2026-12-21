// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// happy-dom with JavaScript evaluation on, so an inline handler in markup that reaches the page really fires.
import { getInstanceByDom, init } from "echarts/dist/echarts.esm.min.mjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chartSafeOption } from "../../src/core/render/chart";
import { byId, deckOf, draw, installFakeCanvas, mount, type Rec } from "./render-dom";

// S08: GHSA-fgmj-fm8m-jvvx (CVE-2026-45249), ECharts before 6.1.0. With a Lines series and a tooltip, and
// no tooltip.formatter, the text in series.data[i].name was written into the tooltip as raw HTML. The
// plugin stays on ECharts 5.5.1; chartSafeOption() makes every tooltip draw on the canvas (renderMode
// richText), so the name is never markup. These tests put the advisory's pattern, and variants of it,
// into the option and look at the DOM and at a global spy.

installFakeCanvas();

const SPY = "__djHits";
const PAYLOADS: Record<string, string> = {
	svg: `<svg onload="${SPY}.push('svg')">`,
	img: `<img src=x onerror="${SPY}.push('img')">`,
	script: `<script>${SPY}.push('script')</script>`,
	js: `<a href="javascript:${SPY}.push('js')">x</a>`,
	broken: `"><svg onload="${SPY}.push('broken')">`,
};
const NAMES = Object.entries(PAYLOADS);
const EVENTS = ["error", "load", "click", "mouseover", "mouseenter", "focus"];

let hits: string[] = [];
const made: { dispose(): void }[] = [];
beforeEach(() => {
	hits = [];
	(window as unknown as Record<string, unknown>)[SPY] = hits;
});
afterEach(() => {
	for (const m of made.splice(0)) m.dispose();
});

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const wait = (ms = 50): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A lines series whose tooltip names are all payloads, for the first line `name`, for the others the from/to names. */
function lines(name: string, extra: Rec = {}): Rec {
	return {
		type: "lines",
		coordinateSystem: "cartesian2d",
		data: [
			{ name, coords: [[0, 0], [5, 5]] },
			{ fromName: name, toName: name, coords: [[1, 1], [4, 2]] },
		],
		...extra,
	};
}

const base = (series: Rec, tooltip: unknown = {}): Rec => ({ tooltip, xAxis: { type: "value" }, yAxis: { type: "value" }, series: [series] });

/** Draws `option` on a canvas and shows the tooltip of line `dataIndex` (each in a chart of its own: a
 *  tooltip shown later replaces the one before). `clean` says whether the plugin's cleaning runs first. */
async function show1(option: Rec, clean: boolean, dataIndex: number): Promise<HTMLElement> {
	const box = mount();
	box.style.cssText = "width:300px;height:200px";
	const inst = init(box, null, { renderer: "canvas" });
	made.push(inst);
	const op = clean ? (chartSafeOption(clone(option)) as Rec) : clone(option);
	inst.setOption(op as Parameters<typeof inst.setOption>[0]);
	inst.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex });
	await wait();
	return box;
}

/** The two lines of `lines()`: one named by `name`, one by `fromName` and `toName`. */
async function show(option: Rec, clean: boolean): Promise<HTMLElement[]> {
	return [await show1(option, clean, 0), await show1(option, clean, 1)];
}

/** Everything that would be code or a request once it is in the page. */
function executable(root: Element): string[] {
	const bad = Array.from(root.querySelectorAll("script, iframe, object, embed, img, svg, a, style, link")).map((n) => n.tagName.toLowerCase());
	for (const n of [root, ...Array.from(root.querySelectorAll("*"))]) {
		for (const a of Array.from(n.attributes)) {
			if (/^on/i.test(a.name) || /javascript:/i.test(a.value)) bad.push(`${n.tagName}[${a.name}]`);
		}
	}
	return bad;
}

/** What the page can run once the tooltip is in it: fires the payloads' events on every node and clicks every link. */
async function provoke(root: Element): Promise<void> {
	for (const n of Array.from(root.querySelectorAll("*"))) {
		for (const type of EVENTS) n.dispatchEvent(new Event(type));
		if (n instanceof HTMLAnchorElement) n.click();
	}
	await wait();
}

/** The text of the tooltip element ECharts builds in html mode: a div next to the two canvases. */
const tipText = (box: HTMLElement): string => Array.from(box.children).filter((c) => c.tagName === "DIV" && c.querySelector("canvas") === null).map((c) => c.textContent).join("");

/** Shows both lines with the cleaning on and expects no markup, no code and no spy hit for either. */
async function expectHarmless(option: Rec): Promise<void> {
	for (const box of await show(option, true)) {
		expect(executable(box)).toEqual([]);
		expect(tipText(box)).toBe(""); // richText mode draws on the canvas: there is no tooltip element to hold text
		await provoke(box);
	}
	expect(hits).toEqual([]);
}

describe("S08 the advisory's pattern is a real danger without the cleaning (the probe)", () => {
	it("S08 raw ECharts 5.5.1 writes a lines series name into its HTML tooltip as markup", async () => {
		const svg = await show1(base(lines(PAYLOADS.svg as string)), false, 0);
		expect(svg.querySelector("svg[onload]")).not.toBeNull();
		const img = await show1(base(lines(PAYLOADS.img as string)), false, 0);
		expect(img.querySelector("img[onerror]")).not.toBeNull();
		const js = await show1(base(lines(PAYLOADS.js as string)), false, 0);
		expect(js.querySelector("a[href^='javascript:']")).not.toBeNull();
		// the same with the tooltip asking for html itself: the advisory does not need the default
		const html = await show1(base(lines(PAYLOADS.svg as string), { renderMode: "html" }), false, 0);
		expect(html.querySelector("svg[onload]")).not.toBeNull();
	});

	it("S08 the same options through chartSafeOption() show no markup", async () => {
		await expectHarmless(base(lines(PAYLOADS.svg as string)));
		await expectHarmless(base(lines(PAYLOADS.svg as string), { renderMode: "html" }));
	});
});

describe("S08 lines series names in tooltips are not run as code", () => {
	it.each(NAMES)("S08 a %s payload as data name, fromName and toName, with the default tooltip", async (_k, payload) => {
		await expectHarmless(base(lines(payload)));
	});

	it.each(NAMES)("S08 a %s payload with a tooltip that asks for html, item or axis trigger", async (_k, payload) => {
		for (const tooltip of [{ renderMode: "html" }, { trigger: "item", renderMode: "html", confine: true }, { trigger: "axis", renderMode: "html" }, { renderMode: "HTML" }, { renderMode: "auto" }, { show: true, appendToBody: true, renderMode: "html" }]) {
			await expectHarmless(base(lines(payload), tooltip));
		}
	});

	it("S08 a tooltip given as a list, every entry html", async () => {
		await expectHarmless(base(lines(PAYLOADS.svg as string), [{ renderMode: "html" }, {}, { renderMode: "html" }]));
	});

	it("S08 the tooltip is in baseOption, a media option or a timeline option, and asks for html", async () => {
		const html = { renderMode: "html" };
		const axes = { xAxis: { type: "value" }, yAxis: { type: "value" } };
		const s = lines(PAYLOADS.svg as string);
		const variants: Rec[] = [
			{ baseOption: { tooltip: html, ...axes, series: [s] } },
			{ baseOption: { ...axes, series: [s] }, media: [{ query: { minWidth: 10 }, option: { tooltip: html } }] },
			{ timeline: { data: ["a"] }, baseOption: { timeline: { data: ["a"] }, ...axes }, options: [{ tooltip: html, series: [s] }] },
			{ timeline: { data: ["a"] }, ...axes, options: [{ tooltip: html, series: [s] }] },
			{ ...axes, series: [{ ...s, tooltip: { renderMode: "html" } }], tooltip: {} },
			{ ...axes, series: [{ ...s, data: (s.data as Rec[]).map((d) => ({ ...d, tooltip: { renderMode: "html" } })) }], tooltip: {} },
		];
		for (const v of variants) await expectHarmless(v);
	});

	it("S08 a lines series with polyline and effect settings, over a polar frame or none, shows nothing as markup", async () => {
		const svg = PAYLOADS.svg as string;
		await expectHarmless(base(lines(svg, { polyline: true, effect: { show: true }, lineStyle: { curveness: 0.2 } })));
		await expectHarmless({ tooltip: { renderMode: "html" }, angleAxis: {}, radiusAxis: {}, polar: {}, series: [lines(svg, { coordinateSystem: "polar" })] });
		await expectHarmless({ tooltip: { renderMode: "html" }, series: lines(svg, { coordinateSystem: undefined }) });
	});

	it("S08 the data item's name stays as written in the deck's option; only what ECharts is given changes", () => {
		const op = base(lines(PAYLOADS.svg as string), { renderMode: "html" });
		const given = chartSafeOption(clone(op)) as Rec;
		const series = (v: Rec): Rec => (v.series as Rec[])[0] as Rec;
		expect(((series(given).data as Rec[])[0] as Rec).name).toBe(PAYLOADS.svg);
		expect((given.tooltip as Rec).renderMode).toBe("richText");
		expect((op.tooltip as Rec).renderMode).toBe("html");
	});
});

describe("S08 the whole slide", () => {
	it("S08 a chart element with a lines series and a tooltip asking for html runs nothing when drawn and hovered", async () => {
		const option = base(lines(`${PAYLOADS.svg}${PAYLOADS.img}${PAYLOADS.js}`), { renderMode: "html", trigger: "item" });
		const { host } = await draw(deckOf([{ id: "c1", type: "chart", x: 0, y: 0, w: 300, h: 200, option }]), { idPrefix: "s8", math: () => () => undefined });
		const chart = byId(host, "c1")?.querySelector<HTMLElement>("[_echarts_instance_]");
		expect(chart).toBeTruthy();
		for (const dataIndex of [0, 1]) {
			getInstanceByDom(chart as HTMLElement)?.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex });
			await wait();
			await provoke(host);
			expect(executable(host)).toEqual([]);
		}
		expect(hits).toEqual([]);
	});
});
