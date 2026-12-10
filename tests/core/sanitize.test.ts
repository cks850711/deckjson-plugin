// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// happy-dom over jsdom: it has constructable stylesheets (used by renderPage), and with JavaScript
// evaluation on it runs inline handlers, inserted scripts and javascript: links, so the S01 spy can fire.
import { getInstanceByDom, init } from "echarts/dist/echarts.esm.min.mjs";
import { beforeEach, describe, expect, it } from "vitest";
import { VERT_MODES, dashArray, dashKind } from "../../src/core/model/constants";
import { presetPaths, shapePaths } from "../../src/core/model/geom";
import { normalizeDeck } from "../../src/core/model/normalize";
import { isLineEl } from "../../src/core/model/shapes";
import type { Deck } from "../../src/core/model/types";
import { own } from "../../src/core/model/util";
import { chartSafeOption } from "../../src/core/render/chart";
import { byId, deckOf as pageOf, draw, installFakeCanvas, mount, type Rec } from "./render-dom";

// S01: foreign decks are untrusted; nothing in them may become executable markup.
// Each payload would push its name onto a global spy if the DOM ever ran it. After drawing, every
// node in the host gets the events the payloads listen for and every link is clicked; the first
// test proves this probe does fire for the same payloads when they are inserted as markup.

installFakeCanvas();

const SPY = "__djHits";
const PAYLOADS = {
	img: `<img src=x onerror="${SPY}.push('img')">`,
	script: `<script>${SPY}.push('script')</script>`,
	svg: `"><svg onload="${SPY}.push('svg')">`,
	js: `javascript:${SPY}.push('js')`,
};
const ALL_TEXT = Object.values(PAYLOADS);
const EVENTS = ["error", "load", "click", "mouseover", "mouseenter", "focus", "input", "animationstart"];
const TYPES = new Set(["text", "shape", "table", "image", "chart", "video"]);

let hits: string[] = [];
beforeEach(() => {
	hits = [];
	(window as unknown as Record<string, unknown>)[SPY] = hits;
});

/** Fires what the payloads listen for on every node under `root` and clicks every link; a
 *  javascript: link runs after a task, hence the wait. */
async function provoke(root: Element): Promise<void> {
	for (const n of Array.from(root.querySelectorAll("*"))) {
		for (const type of EVENTS) n.dispatchEvent(new Event(type));
		if (n instanceof HTMLAnchorElement) n.click();
	}
	await new Promise((resolve) => setTimeout(resolve, 50));
}

/* Drawn once and shared: the chart's entry animation makes each draw take about a second. */
let hostile: Promise<HTMLDivElement> | undefined;
function hostileHost(): Promise<HTMLDivElement> {
	hostile ??= draw(hostileDeck(), { idPrefix: "s" }).then((d) => d.host);
	return hostile;
}

function runs(...texts: string[]): Rec[] {
	return [{ runs: texts.map((text) => ({ text })) }];
}

function hostileDeck(): Rec {
	const { img, script, svg, js } = PAYLOADS;
	const text = (id: string, y: number, extra: Rec): Rec => ({ id, type: "text", x: 0, y, w: 400, h: 40, ...extra });
	return pageOf([
		text("t1", 0, { paras: [{ runs: [{ text: img }, { text: script }, { text: svg }, { text: js, link: { url: js } }] }] }),
		text("t2", 50, { text: `${img} ${script} [link](${js})` }),
		text(svg, 100, { text: "id with markup" }),
		text(img, 150, { text: "another id with markup" }),
		text(js, 200, { text: "id with a script URL" }),
		{ id: "bad1", type: img, x: 0, y: 250, w: 10, h: 10, text: "type with markup" },
		{ id: "bad2", type: `text${script}`, x: 0, y: 260, w: 10, h: 10, text: "type with a script" },
		{ id: "s1", type: "shape", shape: "rect", x: 0, y: 300, w: 200, h: 80, fill: "DDDDDD", paras: runs(svg, img), link: { url: js, tooltip: img } },
		{ id: "tb1", type: "table", x: 0, y: 400, colW: [150, 150], rowH: [30], cells: [[{ text: img }, { text: script }]] },
		{ id: "i1", type: "image", x: 500, y: 0, w: 50, h: 50, dataUrl: js },
		{ id: "v1", type: "video", x: 500, y: 100, w: 80, h: 50, cover: ` ${js}` },
		{ id: "c1", type: "chart", x: 600, y: 200, w: 300, h: 200, option: hostileChart() },
	]);
}

function hostileChart(): Rec {
	const { img, script, svg, js } = PAYLOADS;
	return {
		title: { text: "T", link: js, target: "self", sublink: `\t${js}` },
		tooltip: { formatter: img, renderMode: "html" },
		toolbox: { feature: { dataView: { lang: [img, script, svg], title: img }, saveAsImage: { name: svg } } },
		xAxis: { type: "category", data: ["a", "b"] },
		yAxis: { type: "value" },
		series: { type: "bar", data: [1, 2], tooltip: { formatter: svg } },
	};
}

/** Attribute values that are not shown as text (title is a tooltip, shown literally). */
function attributeProblems(root: Element): string[] {
	const bad: string[] = [];
	for (const n of [root, ...Array.from(root.querySelectorAll("*"))]) {
		for (const a of Array.from(n.attributes)) {
			if (/^on/i.test(a.name)) bad.push(`${n.tagName}[${a.name}]`);
			if (a.name !== "title" && /javascript:/i.test(a.value)) bad.push(`${n.tagName}[${a.name}=${a.value}]`);
		}
	}
	return bad;
}

describe("S01 foreign markup stays text", () => {
	it("S01 the probe catches the payloads when they are inserted as markup", async () => {
		const control = mount();
		// Parsed apart and moved in: the inline handlers become live once the nodes are in the page.
		// The <a> comes first because the svg would swallow a later one as an SVG link.
		const parsed = new DOMParser().parseFromString(`<a href="${PAYLOADS.js}">x</a>${PAYLOADS.img}${PAYLOADS.svg}`, "text/html");
		control.append(...Array.from(parsed.body.childNodes));
		await provoke(control);
		expect(hits.sort()).toEqual(["img", "js", "svg"]);
		// The tooltip probe below would see ECharts' HTML tooltip if the option reached it unchanged.
		const raw = mount();
		raw.style.cssText = "width:300px;height:200px";
		const inst = init(raw, null, { renderer: "canvas" });
		inst.setOption(hostileChart() as Parameters<typeof inst.setOption>[0]);
		inst.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: 0 });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(raw.querySelector("svg[onload]")).not.toBeNull(); // the series formatter wins
		inst.dispose();
	});

	it("S01 HTML in text, tooltips, ids and type fields from a foreign deck does not run code", async () => {
		const host = await hostileHost();
		const chart = byId(host, "c1")?.querySelector<HTMLElement>("[_echarts_instance_]");
		expect(chart).toBeTruthy();
		getInstanceByDom(chart as HTMLElement)?.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: 0 });
		await new Promise((resolve) => setTimeout(resolve, 50));
		await provoke(host);
		expect(hits).toEqual([]);
		expect(host.querySelectorAll("script, iframe, object, embed").length).toBe(0);
		expect(host.querySelectorAll("img[src], svg[onload]").length).toBe(0);
		expect(attributeProblems(host)).toEqual([]);
	});

	it("S01 the payloads appear as literal text where text is shown", async () => {
		const host = await hostileHost();
		expect(byId(host, "t1")?.textContent).toBe(ALL_TEXT.join(""));
		expect(byId(host, "t2")?.textContent).toBe(`${PAYLOADS.img} ${PAYLOADS.script} [link](${PAYLOADS.js})`);
		expect(byId(host, "s1")?.textContent).toBe(PAYLOADS.svg + PAYLOADS.img);
		expect(byId(host, "tb1")?.textContent).toBe(PAYLOADS.img + PAYLOADS.script);
		const linked = byId(host, "t1")?.querySelectorAll("span")[3];
		// S06 (authorized 2026-12-11): a javascript: link is dropped on opening, so the run has no link and no tooltip.
		expect(linked?.title).toBe("");
		expect(byId(host, "s1")?.title).toBe(""); // its link was javascript: too, so it and its tooltip are gone
	});

	it("S01 ids and types with markup are replaced or not drawn, never inserted", async () => {
		const host = await hostileHost();
		const nodes = Array.from(host.querySelectorAll<HTMLElement>("[data-id]"));
		for (const n of nodes) {
			expect(n.dataset.id).toMatch(/^[A-Za-z0-9_-]+$/);
			expect(TYPES.has(n.dataset.type ?? "")).toBe(true);
		}
		const texts = nodes.map((n) => n.textContent);
		expect(texts).toEqual(expect.arrayContaining(["id with markup", "another id with markup", "id with a script URL"]));
		expect(texts).not.toContain("type with markup");
		expect(texts).not.toContain("type with a script");
		expect(nodes.length).toBe(10);
	});

	it("S01 chart options lose HTML tooltips, script links, unescaped data view text and downloads", () => {
		// The same function renderChartInto() applies before ECharts sees the option.
		const op = chartSafeOption(JSON.parse(JSON.stringify(hostileChart()))) as Record<string, Rec>;
		expect(op.tooltip?.renderMode).toBe("richText");
		expect((op.series as unknown as Rec[])[0] ?? op.series).toMatchObject({ tooltip: { renderMode: "richText" } });
		expect(op.title).toEqual({ text: "T", target: "self" });
		const feature = (op.toolbox as { feature: Rec }).feature;
		expect(feature.saveAsImage).toBeUndefined();
		const dv = feature.dataView as { lang: string[]; title: string };
		expect(dv.lang.join("")).not.toMatch(/[<>]/);
		expect(dv.title).toBe("&lt;img src=x onerror=\"__djHits.push('img')\"&gt;");
	});
});

// S02: lookups keyed by deck-provided strings must not walk the prototype chain.
// normalize() and the model lookups the renderer calls are covered first; the last test draws such
// a deck with renderPage().

const NAMES = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];

function elementsOf(deck: Deck): Record<string, unknown>[] {
	return (deck.pages[0] as unknown as { elements: Record<string, unknown>[] }).elements;
}

function deckOf(...extra: Record<string, unknown>[]): Record<string, unknown> {
	const text = { id: "keep", type: "text", x: 0, y: 0, w: 200, h: 40, text: "still here" };
	return { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [text, ...extra] }] };
}

/** Own property names of Object.prototype, and whether a probe key leaked onto plain objects. */
function protoState(): string {
	return JSON.stringify([Object.getOwnPropertyNames(Object.prototype).sort(), Object.getPrototypeOf(Object.prototype), ({} as Record<string, unknown>).polluted]);
}

describe("deck strings never walk the prototype chain", () => {
	it.each(NAMES)("S02 a shape of kind %s falls back to a rectangle", (name) => {
		const shape = { id: "s1", type: "shape", shape: name, x: 0, y: 0, w: 120, h: 80 };
		const { deck } = normalizeDeck(deckOf(shape));
		const el = elementsOf(deck).find((e) => e.id === "s1");
		expect(el?.shape).toBe("rect");
	});

	it.each(NAMES)("S02 a line style of %s on a line is dropped, as for any unknown style", (name) => {
		const line = { id: "l1", type: "shape", shape: "line", x: 0, y: 0, w: 120, h: 0, dash: name };
		const { deck } = normalizeDeck(deckOf(line));
		const el = elementsOf(deck).find((e) => e.id === "l1");
		expect(el?.shape).toBe("line");
		expect(el && "dash" in el).toBe(false);
	});

	it.each(NAMES)("S02 vertical text of %s is dropped from text boxes and shapes with text", (name) => {
		const box = { id: "v1", type: "text", x: 0, y: 0, w: 120, h: 80, text: "abc", vert: name };
		const shape = { id: "v2", type: "shape", shape: "rect", x: 0, y: 0, w: 120, h: 80, paras: [{ runs: [{ text: "abc" }] }], vert: name };
		const { deck } = normalizeDeck(deckOf(box, shape));
		for (const id of ["v1", "v2"]) {
			const el = elementsOf(deck).find((e) => e.id === id);
			expect(el && "vert" in el).toBe(false);
		}
	});

	it("S02 a valid vertical mode and dash style are kept", () => {
		const box = { id: "v1", type: "text", x: 0, y: 0, w: 120, h: 80, text: "abc", vert: "eaVert" };
		const line = { id: "l1", type: "shape", shape: "line", x: 0, y: 0, w: 120, h: 0, dash: "dash" };
		const { deck } = normalizeDeck(deckOf(box, line));
		expect(elementsOf(deck).find((e) => e.id === "v1")?.vert).toBe("eaVert");
		expect(elementsOf(deck).find((e) => e.id === "l1")?.dash).toBe("dash");
	});

	it("S02 all the fields at once: the page keeps every element and opening throws nothing", () => {
		const els: Record<string, unknown>[] = [];
		NAMES.forEach((n, i) => {
			els.push({ id: `s${i}`, type: "shape", shape: n, x: 0, y: 0, w: 100, h: 60, dash: n, paras: [{ runs: [{ text: n }] }], vert: n });
			els.push({ id: `l${i}`, type: "shape", shape: "arrow", x: 0, y: 0, w: 100, h: 0, dash: n });
			els.push({ id: `t${i}`, type: "text", x: 0, y: 0, w: 100, h: 60, text: n, vert: n });
		});
		const { deck } = normalizeDeck(deckOf(...els));
		const out = elementsOf(deck);
		expect(out.map((e) => e.id)).toEqual(["keep", ...els.map((e) => e.id)]);
		expect(out.find((e) => e.id === "keep")?.text).toBe("still here");
	});

	it("S02 Object.prototype is unchanged after opening such a deck", () => {
		const before = protoState();
		const els = NAMES.map((n, i) => ({ id: `s${i}`, type: "shape", shape: n, dash: n, vert: n, x: 0, y: 0, w: 50, h: 50, paras: [{ runs: [{ text: n }] }] }));
		const raw = JSON.stringify(deckOf(...els));
		normalizeDeck(JSON.parse(raw));
		expect(protoState()).toBe(before);
	});

	it("S02 a map named __proto__ is stored as a plain entry and does not change the prototype", () => {
		const geo = { type: "FeatureCollection", features: [] };
		const raw = `{"format":"deckjson","version":1,"maps":{"__proto__":${JSON.stringify(geo)}},"pages":[{"id":"p1","elements":[]}]}`;
		const before = protoState();
		const { deck } = normalizeDeck(JSON.parse(raw));
		const maps = (deck as unknown as { maps: Record<string, unknown> }).maps;
		expect(Object.keys(maps)).toEqual(["__proto__"]);
		expect(Object.getPrototypeOf(maps)).toBe(Object.prototype);
		expect(protoState()).toBe(before);
	});

	it("S02 drawing a deck with such fields throws nothing and draws every element", async () => {
		const els: Record<string, unknown>[] = [];
		NAMES.forEach((n, i) => {
			els.push({ id: `s${i}`, type: "shape", shape: n, x: 0, y: 0, w: 100, h: 60, fill: "CCCCCC", dash: n, paras: [{ runs: [{ text: n }] }], vert: n });
			els.push({ id: `l${i}`, type: "shape", shape: "arrow", x: 0, y: 0, w: 100, h: 0, dash: n });
			els.push({ id: `t${i}`, type: "text", x: 0, y: 0, w: 100, h: 60, text: n, vert: n });
		});
		const { host, result } = await draw(deckOf(...els), { idPrefix: "p" });
		const drawn = Array.from(host.querySelectorAll<HTMLElement>("[data-id]")).map((e) => e.dataset.id);
		expect(drawn).toEqual(["keep", ...els.map((e) => e.id)]);
		expect(byId(host, "keep")?.textContent).toBe("still here");
		expect(result.problems).toEqual([]);
		NAMES.forEach((n, i) => {
			expect(byId(host, `s${i}`)?.querySelector("path")?.getAttribute("d")).toBe(presetPaths("rect", 100, 60)[0]?.d);
			expect(byId(host, `s${i}`)?.textContent).toBe(n);
			expect(byId(host, `l${i}`)?.querySelector("line")?.hasAttribute("stroke-dasharray")).toBe(false);
			for (const id of [`s${i}`, `t${i}`]) expect(byId(host, id)?.querySelector<HTMLElement>(".txt")?.style.writingMode).toBe("");
		});
	});

	it.each(NAMES)("S02 the lookups used for drawing give the documented default for %s", (name) => {
		// Called directly: drawing and the editor may hold values that were not normalized.
		expect(isLineEl({ type: "shape", shape: name })).toBe(false);
		expect(dashKind({ dash: name }).key).toBe("solid");
		expect(dashArray({ dash: name }, 2)).toBe("");
		expect(own(VERT_MODES, name)).toBeUndefined();
		const rect = presetPaths("rect", 100, 60);
		expect(shapePaths({ shape: name, w: 100, h: 60 })).toEqual(rect);
		expect(presetPaths(name, 100, 60)).toEqual([]);
	});
});
