// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// JavaScript evaluation is on so that the S05 spy can fire: inline handlers, inserted scripts and
// javascript: links run in this DOM, which is what makes "nothing ran" a meaningful result.
import { getInstanceByDom, init } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it } from "vitest";
import { PAYLOADS, SPY, attributeProblems, hits, provoke, requests } from "./clipboard-safe-helpers";
import { apply, area, cleanUp, confirm, open, openChart, optionOf, role, tab, typeText, type JsonHarness, type Rec } from "./chart-json-helpers";
import { field, tickBox, type, type Harness } from "./chart-helpers";

// S05: the chart window takes an option from outside (typed or pasted on the option JSON page, or
// already in the chart when the deck came from someone else). Strings in it that look like markup,
// script URLs or functions must never run: not while the window shows them, not while the slide
// draws them, not when the tooltip opens. The option is only ever data; it is made harmless when the
// chart is drawn (render/chart.ts), so these tests go through the window and then look at the DOM,
// at the requests, and at the option ECharts was actually given.

cleanUp();

const { img, script, svg, js } = PAYLOADS;
const FN = `function(){ ${SPY}.push('fn'); return 'x'; }`;
const IIFE = `(function(){ ${SPY}.push('iife'); })()`;
const ARROW = `() => ${SPY}.push('arrow')`;

/** Strings that would run something in as many of the places an option has text as possible. */
function hostile(): Rec {
	return {
		animation: false,
		title: { text: img, subtext: script, link: js, target: "self", sublink: `\t${js}` },
		tooltip: { formatter: img, renderMode: "html" },
		legend: { data: [svg, "B"], tooltip: { show: true, formatter: img } },
		toolbox: { feature: { dataView: { lang: [img, script, svg], title: img }, saveAsImage: { name: svg } } },
		xAxis: { type: "category", data: [img, "b"], axisLabel: { formatter: FN } },
		yAxis: { type: "value", name: script },
		series: [
			{ name: svg, type: "bar", data: [1, 2], label: { show: true, formatter: img }, tooltip: { formatter: svg } },
			{ name: "B", type: "line", data: [{ value: 3, name: img, tooltip: { formatter: img } }, 4], label: { formatter: IIFE } },
		],
	};
}

/* The visual page helpers read only `root` and `ed`, which both harnesses have. */
const vh = (h: JsonHarness): Harness => h as unknown as Harness;

const SIZE = "width:400px;height:300px";
const chartNode = (h: JsonHarness): HTMLElement | null => h.root.querySelector<HTMLElement>('.el[data-id="c1"] [_echarts_instance_]');
const instOf = (h: JsonHarness) => getInstanceByDom(chartNode(h) as HTMLElement);
const wait = (ms = 50): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** What a person does with a chart: hover it (tooltips open), then every event and click lands on every node. */
async function useIt(h: JsonHarness): Promise<void> {
	expect(chartNode(h)).not.toBeNull();
	for (const seriesIndex of [0, 1]) instOf(h)?.dispatchAction({ type: "showTip", seriesIndex, dataIndex: 0 });
	await wait();
	await provoke(h.root, "button");
}

function nothingRan(h: JsonHarness): void {
	expect(hits).toEqual([]);
	expect(requests).toEqual([]);
	expect(h.root.querySelectorAll("script, iframe, object, embed, img[src], svg[onload]").length).toBe(0);
	expect(attributeProblems(h.root)).toEqual([]);
}

/** The option ECharts holds after the slide drew it. */
const given = (h: JsonHarness): Rec => instOf(h)?.getOption() as Rec;
const first = (v: unknown): Rec => (Array.isArray(v) ? v[0] : v) as Rec;

const onJson = async (option?: Rec): Promise<JsonHarness> => {
	const h = await open(option ? { option } : {});
	await openChart(h, "c1");
	tab(h, "json");
	return h;
};

describe("S05 the probe", () => {
	it("S05 the same option handed to ECharts as it is does run code, so the tests below can see it", async () => {
		const raw = document.createElement("div");
		raw.style.cssText = SIZE;
		document.body.appendChild(raw);
		const inst = init(raw, null, { renderer: "canvas" });
		inst.setOption(hostile() as Parameters<typeof inst.setOption>[0]);
		inst.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: 0 });
		await wait();
		expect(raw.querySelector("svg[onload]")).not.toBeNull();
		await provoke(raw);
		expect(hits).toContain("svg");
		inst.dispose();
	});
});

describe("S05 the option JSON page", () => {
	it("S05 Apply with HTML, script URLs and function strings in tooltips, labels, titles, names and the data view runs nothing", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify(hostile()));
		await apply(h);
		expect(h.notices).toEqual([]);
		await useIt(h);
		nothingRan(h);
	});

	it("S05 the strings stay as typed in the deck; what ECharts is given has them made harmless", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify(hostile()));
		await apply(h);
		const stored = optionOf(h, "c1");
		expect((stored.tooltip as Rec).formatter).toBe(img);
		expect((stored.title as Rec).link).toBe(js);
		expect(((stored.xAxis as Rec).axisLabel as Rec).formatter).toBe(FN);
		await wait();
		const op = given(h);
		expect(first(op.tooltip).renderMode).toBe("richText");
		expect(first(first(op.series).tooltip).renderMode).toBe("richText");
		expect(first(op.title).link).toBeUndefined();
		expect(first(op.title).sublink).toBeUndefined();
		const feature = first(op.toolbox).feature as Rec;
		expect(feature.saveAsImage).toBeUndefined();
		const dv = feature.dataView as { lang: string[]; title: string };
		expect(dv.lang.some((s) => /[<>]/.test(s))).toBe(false);
		expect(dv.lang.join("")).toContain("&lt;img");
		expect(dv.title).not.toMatch(/[<>]/);
	});

	it("S05 OK writes the same option, closes the window, and the slide runs nothing", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify(hostile()));
		await confirm(h);
		expect(role(h.root, "chart-modal")?.hidden).toBe(true);
		await useIt(h);
		nothingRan(h);
	});

	it("S05 function strings in every place a formatter goes are kept as strings and never called", async () => {
		const h = await onJson();
		const fns = [FN, IIFE, ARROW, `javascript:${SPY}.push('fnjs')`, `{c}${FN}`];
		typeText(
			h,
			JSON.stringify({
				animation: false,
				tooltip: { formatter: FN },
				xAxis: { type: "category", data: ["a", "b"], axisLabel: { formatter: IIFE } },
				yAxis: { type: "value", axisLabel: { formatter: ARROW } },
				series: fns.map((f, i) => ({ type: "bar", name: f, data: [1, 2], label: { show: true, formatter: f }, tooltip: { formatter: f }, itemStyle: { color: f }, stack: String(i) })),
			}),
		);
		await apply(h);
		await useIt(h);
		nothingRan(h);
		const op = given(h);
		expect(typeof first(op.tooltip).formatter).not.toBe("function");
		expect(typeof ((first(op.xAxis).axisLabel as Rec).formatter)).not.toBe("function");
		expect(typeof ((first(op.yAxis).axisLabel as Rec).formatter)).not.toBe("function");
	});

	it("S05 the hostile text typed in the box stays in the box as text and adds nothing to the window", async () => {
		const h = await onJson();
		const text = JSON.stringify(hostile(), null, 1);
		typeText(h, text);
		await apply(h);
		expect(area(h).value).toBe(text);
		await provoke(h.root, "button");
		nothingRan(h);
	});

	it("S05 a link that runs script is gone from what ECharts opens when the title is clicked, whatever hides it", async () => {
		const h = await onJson();
		const links = [js, ` ${js}`, `java\tscript:${SPY}.push('js')`, `JAVASCRIPT:${SPY}.push('js')`, `data:text/html,${script}`];
		typeText(h, JSON.stringify({ animation: false, title: links.map((link, i) => ({ text: `t${String(i)}`, link, sublink: link, target: "self", top: i * 20 })), series: [{ type: "treemap", nodeClick: "link", data: links.map((link) => ({ name: "n", value: 1, link })) }] }));
		await apply(h);
		await wait();
		const op = given(h);
		for (const t of op.title as Rec[]) {
			expect(t.link).toBeUndefined();
			expect(t.sublink).toBeUndefined();
		}
		for (const d of first(op.series).data as Rec[]) expect(d.link).toBeUndefined();
		await provoke(h.root, "button");
		nothingRan(h);
	});

	it("S05 images in symbols, icons and fills are not requested, and a script URL in one is not drawn", async () => {
		const h = await onJson();
		typeText(
			h,
			JSON.stringify({
				animation: false,
				xAxis: { type: "category", data: ["a", "b"] },
				yAxis: { type: "value" },
				legend: { icon: `image://${js}` },
				toolbox: { feature: { restore: { icon: "image://https://tracker.example.invalid/i.png" } } },
				series: [{ type: "line", data: [1, 2], symbol: "image://https://tracker.example.invalid/p.png", markLine: { symbol: [`image://${js}`, "arrow"], data: [{ yAxis: 1 }] } }],
			}),
		);
		await apply(h);
		await useIt(h);
		nothingRan(h);
	});
});

describe("S05 the visual page", () => {
	it("S05 a chart that came with hostile strings opens in the window, shows them as text and runs nothing", async () => {
		const h = await open({ option: hostile() });
		await openChart(h, "c1");
		await useIt(h);
		nothingRan(h);
		const modal = role(h.root, "chart-modal") as HTMLElement;
		expect(modal.hidden).toBe(false);
		/* The series name is shown on the page as the text it is. */
		expect(modal.textContent).toContain(svg);
		expect(modal.querySelectorAll("img, script, svg, iframe, object, embed").length).toBe(0);
	});

	it("S05 the title field takes hostile text, the chart shows it on the canvas and runs nothing", async () => {
		const h = await open({ option: hostile() });
		await openChart(h, "c1");
		await type(vh(h), "標題|text|圖表標題", `${img}${script}${svg}`);
		expect((optionOf(h, "c1").title as Rec).text).toBe(`${img}${script}${svg}`);
		await useIt(h);
		nothingRan(h);
		expect((field(vh(h), "標題|text|圖表標題") as HTMLInputElement).value).toBe(`${img}${script}${svg}`);
	});

	it("S05 ticking and typing on the page again and again with hostile strings in the option runs nothing", async () => {
		const h = await open({ option: hostile() });
		await openChart(h, "c1");
		for (const key of Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="chart-field"][type="checkbox"]')).map((n) => n.dataset.key ?? "")) {
			await tickBox(vh(h), key);
			await tickBox(vh(h), key);
		}
		await useIt(h);
		nothingRan(h);
	});

	it("S05 going from the option JSON page to the visual page and back with hostile strings runs nothing", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify(hostile()));
		await apply(h);
		tab(h, "vis");
		await useIt(h);
		nothingRan(h);
		tab(h, "json");
		expect(area(h).value).toBe(JSON.stringify(optionOf(h, "c1"), null, 1));
		await confirm(h);
		await useIt(h);
		nothingRan(h);
	});

	it("S05 undo and redo of a hostile option run nothing", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify(hostile()));
		await apply(h);
		h.ed.undo();
		await h.ed.render();
		h.ed.redo();
		await h.ed.render();
		await useIt(h);
		nothingRan(h);
	});
});
