import { describe, expect, it } from "vitest";
import { chartDropProtoTypes, chartSafeOption } from "../../src/core/render/chart";

// S01 and S02: the pure cleaning functions applied to a chart option before ECharts sees it.

type Rec = Record<string, unknown>;
const sub = (o: unknown, ...path: (string | number)[]): unknown => path.reduce<unknown>((v, k) => (v as Rec | undefined)?.[k], o);

describe("S01 chartSafeOption", () => {
	const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
	const safe = (v: unknown): Rec => chartSafeOption(clone(v)) as Rec;

	it("S01 every object named tooltip is switched to richText, wherever it sits and whatever it said", () => {
		const op = safe({
			tooltip: { renderMode: "html", formatter: "<b>" },
			legend: { tooltip: { show: true } },
			baseOption: { tooltip: [{ a: 1 }, { renderMode: "html" }], series: [{ tooltip: { formatter: "x" }, data: [{ tooltip: { formatter: "y" }, value: 1 }] }] },
			media: [{ option: { tooltip: {} } }],
			timeline: { options: [{ tooltip: { renderMode: "html" } }] },
		});
		const rm = (...path: (string | number)[]): unknown => sub(op, ...path, "renderMode");
		expect(rm("tooltip")).toBe("richText");
		expect(rm("legend", "tooltip")).toBe("richText");
		expect(rm("baseOption", "tooltip", 0)).toBe("richText");
		expect(rm("baseOption", "tooltip", 1)).toBe("richText");
		expect(rm("baseOption", "series", 0, "tooltip")).toBe("richText");
		expect(rm("baseOption", "series", 0, "data", 0, "tooltip")).toBe("richText");
		expect(rm("media", 0, "option", "tooltip")).toBe("richText");
		expect(rm("timeline", "options", 0, "tooltip")).toBe("richText");
		expect(sub(op, "tooltip", "formatter")).toBe("<b>");
	});

	it("S01 a tooltip that is not an object is left as it is, and the walk goes on", () => {
		const op = safe({ tooltip: "text", series: [{ tooltip: null }, { tooltip: 5 }, { tooltip: ["a", { x: 1 }] }, { tooltip: { renderMode: "html" } }] });
		expect(op.tooltip).toBe("text");
		expect(sub(op, "series", 0, "tooltip")).toBeNull();
		expect(sub(op, "series", 1, "tooltip")).toBe(5);
		expect(sub(op, "series", 2, "tooltip")).toEqual(["a", { x: 1, renderMode: "richText" }]);
		expect(sub(op, "series", 3, "tooltip", "renderMode")).toBe("richText");
	});

	it("S01 only http and https links stay, in any case and also in lists of items", () => {
		const keep = ["http://example.com", "https://example.com/a?b=1", "HTTP://EXAMPLE.COM", "HtTpS://x", "http:", "https:relative"];
		const lose = ["javascript:alert(1)", " javascript:alert(1)", "\tjava\nscript:x", "JAVASCRIPT:x", "vbscript:x", "data:text/html,x", "ftp://x", "mailto:a@b.c", "//example.com", "/path", "relative", "", "xhttp://x", "x http://y", " ", "blob:https://x"];
		const op = safe({
			title: [...keep, ...lose].map((v, i) => ({ text: String(i), link: v, sublink: v })),
		}) as unknown as { title: Rec[] };
		keep.forEach((v, i) => {
			expect(op.title[i]?.link, v).toBe(v);
			expect(op.title[i]?.sublink, v).toBe(v);
		});
		lose.forEach((v, i) => {
			const t = op.title[keep.length + i] as Rec;
			expect("link" in t, JSON.stringify(v)).toBe(false);
			expect("sublink" in t, JSON.stringify(v)).toBe(false);
			expect(t.text).toBe(String(keep.length + i));
		});
	});

	it("S01 a link in a tree node is removed like a title link, at any depth", () => {
		const op = safe({ series: [{ type: "treemap", data: [{ name: "a", link: "javascript:x", children: [{ name: "b", link: "https://ok.example", children: [{ name: "c", link: "javascript:y" }] }] }] }] });
		const a = sub(op, "series", 0, "data", 0) as Rec;
		expect("link" in a).toBe(false);
		expect(sub(a, "children", 0, "link")).toBe("https://ok.example");
		expect("link" in (sub(a, "children", 0, "children", 0) as Rec)).toBe(false);
	});

	it("S01 a list of links is kept only when every entry is an object (axisPointer.link), and removed when one is not", () => {
		const op = safe({
			axisPointer: { link: [{ xAxisIndex: "all" }, { yAxisIndex: [0] }] },
			a: { link: ["javascript:x"] },
			b: { link: [{ ok: 1 }, "javascript:x"] },
			c: { link: [] },
			d: { link: [null] },
			e: { link: [[{ ok: 1 }]] },
			f: { sublink: ["https://ok.example"] },
		});
		expect(sub(op, "axisPointer", "link")).toEqual([{ xAxisIndex: "all" }, { yAxisIndex: [0] }]);
		expect("link" in (op.a as Rec)).toBe(false);
		expect("link" in (op.b as Rec)).toBe(false);
		expect(sub(op, "c", "link")).toEqual([]);
		expect("link" in (op.d as Rec)).toBe(false);
		expect("link" in (op.e as Rec)).toBe(false);
		expect("sublink" in (op.f as Rec)).toBe(false);
	});

	it("S01 other fields that merely sit next to a link, and non-link keys holding URLs, are not touched", () => {
		const op = safe({ title: { text: "T", subtext: "javascript:x", target: "self", link: "javascript:x" }, other: { href: "javascript:x", links: "javascript:x", Link: "javascript:x" } });
		expect(op.title).toEqual({ text: "T", subtext: "javascript:x", target: "self" });
		expect(op.other).toEqual({ href: "javascript:x", links: "javascript:x", Link: "javascript:x" });
	});

	it("S01 saveAsImage is removed from every toolbox, whether the toolbox is one object or a list", () => {
		const op = safe({ toolbox: { feature: { saveAsImage: { name: "x" }, restore: {} } } });
		expect(sub(op, "toolbox", "feature")).toEqual({ restore: {} });
		const list = safe({ toolbox: [{ feature: { saveAsImage: {} } }, { feature: { saveAsImage: {}, dataZoom: {} } }] });
		expect(sub(list, "toolbox")).toEqual([{ feature: {} }, { feature: { dataZoom: {} } }]);
		const nested = safe({ baseOption: { toolbox: { feature: { saveAsImage: {} } } }, options: [{ toolbox: { feature: { saveAsImage: {} } } }] });
		expect(sub(nested, "baseOption", "toolbox", "feature")).toEqual({});
		expect(sub(nested, "options", 0, "toolbox", "feature")).toEqual({});
	});

	it("S01 a toolbox without usable features is passed on and does not stop the walk", () => {
		const op = safe({
			toolbox: [{ show: true }, { feature: null }, { feature: "x" }, { feature: 5 }, { feature: { saveAsImage: {} } }, { feature: { dataView: "text" } }, { feature: { dataView: null } }, { feature: {} }, null, 7, "s"],
			tooltip: {},
		});
		expect(sub(op, "toolbox")).toEqual([{ show: true }, { feature: null }, { feature: "x" }, { feature: 5 }, { feature: {} }, { feature: { dataView: "text" } }, { feature: { dataView: null } }, { feature: {} }, null, 7, "s"]);
		expect(sub(op, "tooltip", "renderMode")).toBe("richText");
	});

	it("S01 data view texts are written out as plain text: & < > escaped in that order, everything made a string", () => {
		const op = safe({ toolbox: { feature: { dataView: { lang: ['<a href="x">&amp;</a>', "a & b > c", 5, null, ""], title: "<i>&</i>", readOnly: true } } } });
		const dv = sub(op, "toolbox", "feature", "dataView") as Rec;
		expect(dv.lang).toEqual(['&lt;a href="x"&gt;&amp;amp;&lt;/a&gt;', "a &amp; b &gt; c", "5", "null", ""]);
		expect(dv.title).toBe("&lt;i&gt;&amp;&lt;/i&gt;");
		expect(dv.readOnly).toBe(true);
	});

	it("S01 a data view lang that is not a list, or a title that is not text, is removed", () => {
		for (const lang of ["<img>", { 0: "<img onerror=x>" }, 5, null, true]) {
			const dv = sub(safe({ toolbox: { feature: { dataView: { lang, title: "t" } } } }), "toolbox", "feature", "dataView") as Rec;
			expect("lang" in dv, JSON.stringify(lang)).toBe(false);
			expect(dv.title).toBe("t");
		}
		for (const title of [5, null, { a: 1 }, ["<b>"], true]) {
			const dv = sub(safe({ toolbox: { feature: { dataView: { title, lang: ["l"] } } } }), "toolbox", "feature", "dataView") as Rec;
			expect("title" in dv, JSON.stringify(title)).toBe(false);
			expect(dv.lang).toEqual(["l"]);
		}
	});

	it("S01 a data view without lang or title gets none added", () => {
		const dv = sub(safe({ toolbox: { feature: { dataView: { readOnly: false } } } }), "toolbox", "feature", "dataView");
		expect(dv).toEqual({ readOnly: false });
		expect(sub(safe({ toolbox: { feature: { saveAsImage: {} } } }), "toolbox", "feature")).toEqual({});
	});

	it("S01 the toolbox rules apply only to keys named toolbox", () => {
		const op = safe({ other: { feature: { saveAsImage: {}, dataView: { lang: ["<b>"], title: "<b>" } } }, toolboxes: { feature: { saveAsImage: {} } } });
		expect(sub(op, "other", "feature")).toEqual({ saveAsImage: {}, dataView: { lang: ["<b>"], title: "<b>" } });
		expect(sub(op, "toolboxes", "feature")).toEqual({ saveAsImage: {} });
	});

	it("S01 a list inside a list is walked, and nulls, numbers and strings anywhere do not stop the walk", () => {
		const op = safe({ a: [[{ tooltip: {} }], [[{ title: { link: "javascript:x" } }]]], b: [null, 1, "s", true, [null]], c: null, d: 0, e: "" });
		expect(sub(op, "a", 0, 0, "tooltip", "renderMode")).toBe("richText");
		expect("link" in (sub(op, "a", 1, 0, 0, "title") as Rec)).toBe(false);
		expect(op.b).toEqual([null, 1, "s", true, [null]]);
		expect([op.c, op.d, op.e]).toEqual([null, 0, ""]);
	});

	it("S01 chartSafeOption also drops proto-chain series and returns the same object it was given", () => {
		const input = { series: [{ type: "toString" }, { type: "line" }] };
		const out = chartSafeOption(input);
		expect(out).toBe(input);
		expect(input.series).toEqual([{ type: "line" }]);
	});
});

describe("S02 chartDropProtoTypes", () => {
	const NAMES = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "__defineGetter__", "__lookupSetter__"];
	const run = (v: unknown): Rec => chartDropProtoTypes(JSON.parse(JSON.stringify(v))) as Rec;

	it.each(NAMES)("S02 a series of type %s is removed from a list and a lone series object is removed", (name) => {
		const op = JSON.parse(`{"series":[{"type":"${name}"},{"type":"bar"}]}`) as Rec;
		expect(sub(chartDropProtoTypes(op), "series")).toEqual([{ type: "bar" }]);
		const lone = JSON.parse(`{"title":{"text":"x"},"series":{"type":"${name}"}}`) as Rec;
		const out = chartDropProtoTypes(lone) as Rec;
		expect("series" in out).toBe(false);
		expect(out.title).toEqual({ text: "x" });
	});

	it("S02 ordinary and unknown series, and series that are not objects, stay for ECharts to deal with", () => {
		const series = [{ type: "bar" }, { type: "Constructor" }, { type: "unknownThing" }, { name: "no type" }, { type: 5 }, { type: null }, { type: ["constructor"] }, { type: { a: 1 } }, "constructor", null, 7, ["constructor"]];
		expect(sub(run({ series }), "series")).toEqual(series);
		expect(sub(run({ series: { type: "bar" } }), "series")).toEqual({ type: "bar" });
		expect(run({ series: "constructor" }).series).toBe("constructor");
		expect(run({ series: null }).series).toBeNull();
	});

	it("S02 magicType lists lose proto-chain names and keep the rest in order", () => {
		const op = run({ toolbox: { feature: { magicType: { type: ["line", "constructor", "bar", "toString", "stack", "__proto__", 5, null] } } } });
		expect(sub(op, "toolbox", "feature", "magicType", "type")).toEqual(["line", "bar", "stack", 5, null]);
		expect(run({ magicType: { type: "constructor" } }).magicType).toEqual({ type: "constructor" });
		expect(run({ magicType: ["constructor"] }).magicType).toEqual(["constructor"]);
		expect(run({ magicType: { show: true } }).magicType).toEqual({ show: true });
		expect(run({ magicType: null }).magicType).toBeNull();
	});

	it("S02 the rule is for keys named series and magicType only", () => {
		const op = run({ data: [{ type: "constructor" }], xAxis: [{ type: "toString" }], legend: { type: "valueOf" }, other: { series: 1, type: "constructor" } });
		expect(op).toEqual({ data: [{ type: "constructor" }], xAxis: [{ type: "toString" }], legend: { type: "valueOf" }, other: { series: 1, type: "constructor" } });
	});

	it("S02 a type list under any other key is not filtered", () => {
		const op = run({ other: { type: ["constructor", "bar"] }, legend: [{ type: ["toString"] }] });
		expect(op).toEqual({ other: { type: ["constructor", "bar"] }, legend: [{ type: ["toString"] }] });
	});

	it("S02 series are found in every place an option can hold them", () => {
		const bad = { type: "constructor" };
		const op = run({
			baseOption: { series: [bad, { type: "bar" }] },
			media: [{ option: { series: bad } }, { option: { series: [bad] } }],
			timeline: { options: [{ series: [bad, { type: "line" }] }] },
			options: [[{ series: [bad] }]],
		});
		expect(sub(op, "baseOption", "series")).toEqual([{ type: "bar" }]);
		expect("series" in (sub(op, "media", 0, "option") as Rec)).toBe(false);
		expect(sub(op, "media", 1, "option", "series")).toEqual([]);
		expect(sub(op, "timeline", "options", 0, "series")).toEqual([{ type: "line" }]);
		expect(sub(op, "options", 0, 0, "series")).toEqual([]);
	});

	it("S02 magicType inside the series that stay is cleaned as well", () => {
		const op = run({ series: [{ type: "constructor", x: { magicType: { type: ["constructor"] } } }, { type: "bar", y: { magicType: { type: ["bar", "valueOf"] } } }] });
		expect(sub(op, "series")).toEqual([{ type: "bar", y: { magicType: { type: ["bar"] } } }]);
	});

	it("S02 nulls, numbers, strings and nested lists anywhere do not stop it, and the same object comes back", () => {
		const input: Rec = { a: null, b: 0, c: "s", d: [null, 1, "x", [{ series: [{ type: "valueOf" }] }]], e: { f: [] } };
		const out = chartDropProtoTypes(input);
		expect(out).toBe(input);
		expect(input).toEqual({ a: null, b: 0, c: "s", d: [null, 1, "x", [{ series: [] }]], e: { f: [] } });
		expect(chartDropProtoTypes(null)).toBeNull();
		expect(chartDropProtoTypes("text")).toBe("text");
		expect(chartDropProtoTypes(5)).toBe(5);
	});

	it("S02 Object.prototype is untouched after cleaning an option full of such names", () => {
		const before = JSON.stringify(Object.getOwnPropertyNames(Object.prototype).sort());
		run({ series: [{ type: "__proto__" }, { type: "constructor" }], toolbox: { feature: { magicType: { type: ["__proto__"] } } } });
		expect(JSON.stringify(Object.getOwnPropertyNames(Object.prototype).sort())).toBe(before);
		expect(({} as Rec).polluted).toBeUndefined();
	});
});
