// @vitest-environment happy-dom
import { getMap } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it, vi } from "vitest";
import type { ChartElement } from "../../src/core/model/types";
import type { RenderContext } from "../../src/core/render/context";
import { renderChartInto } from "../../src/core/render/chart";
import { makeDoc } from "./markup-dom";

// ECharts is replaced by a recorder for init(); registerMap() and getMap() stay real. The tests then
// look at the exact option ECharts is handed, which is where the deck's untrusted option ends.
const calls: { option: unknown; notMerge: unknown; order: string[] }[] = [];
const order: string[] = [];
let initError: Error | null = null;
let setOptionError: Error | null = null;

vi.mock("echarts/dist/echarts.esm.min.mjs", async (importOriginal) => ({
	...(await importOriginal<typeof import("echarts/dist/echarts.esm.min.mjs")>()),
	init: (...args: unknown[]) => {
		order.push("init");
		if (initError) throw initError;
		const handlers: Record<string, (() => void)[]> = {};
		return {
			args,
			dispose: () => undefined,
			on: (ev: string, fn: () => void) => {
				order.push(`on:${ev}`);
				(handlers[ev] ??= []).push(fn);
			},
			setOption: (option: unknown, notMerge: unknown) => {
				order.push("setOption");
				calls.push({ option, notMerge, order: [...order] });
				if (setOptionError) throw setOptionError;
				for (const fn of handlers.finished ?? []) fn(); // animation off: finished fires inside
			},
		};
	},
}));

type Rec = Record<string, unknown>;
const GEO = (x: number): Rec => ({ type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "A" }, geometry: { type: "Polygon", coordinates: [[[0, 0], [x, 0], [x, 1], [0, 0]]] } }] });

interface Fx {
	ctx: RenderContext;
	box: HTMLElement;
}
function fx(prefix: string, maps?: Rec): Fx {
	const doc = makeDoc();
	const ctx = {
		doc,
		win: { setTimeout: (fn: () => void) => fn },
		deck: maps === undefined ? {} : { maps },
		idPrefix: prefix,
		labels: { optionError: (m: string) => `option error: ${m}` },
		elementId: "c1",
		pending: [] as Promise<void>[],
		problems: [] as { kind: string; elementId: string; message: string }[],
		charts: [] as { dispose(): void }[],
	} as unknown as RenderContext;
	return { ctx, box: doc.createElement("div") };
}
const chart = (option: unknown): ChartElement => ({ id: "c1", type: "chart", x: 0, y: 0, w: 320, h: 180, option }) as unknown as ChartElement;
function drawn(prefix: string, option: unknown, maps?: Rec): Rec {
	const { ctx, box } = fx(prefix, maps);
	renderChartInto(ctx, box, chart(option));
	return calls[calls.length - 1]?.option as Rec;
}
const sub = (o: unknown, ...path: (string | number)[]): unknown => path.reduce<unknown>((v, k) => (v as Rec | undefined)?.[k], o);

describe("S01 the option ECharts is given", () => {
	it("S01 renderChartInto hands ECharts a cleaned copy and leaves the deck's own option as it was", () => {
		const option = { tooltip: { formatter: "<img src=x>" }, title: { text: "T", link: "javascript:x" }, series: [{ type: "bar", data: [1] }] };
		const before = JSON.stringify(option);
		const op = drawn("p", option);
		expect(sub(op, "tooltip", "renderMode")).toBe("richText");
		expect(sub(op, "title")).toEqual({ text: "T" });
		expect(JSON.stringify(option)).toBe(before);
		expect(op).not.toBe(option);
		expect(calls[calls.length - 1]?.notMerge).toBe(true);
	});

	it("S01 the series of proto-chain names never reach ECharts", () => {
		const op = drawn("p", { series: [{ type: "constructor" }, { type: "bar", data: [1] }] });
		expect(sub(op, "series")).toEqual([{ type: "bar", data: [1] }]);
	});

	it("S01 the listener for finished is attached before the option is set, so a chart without animation settles", async () => {
		const { ctx, box } = fx("p");
		order.length = 0;
		renderChartInto(ctx, box, chart({ animation: false, series: [] }));
		expect(order).toEqual(["init", "on:finished", "setOption"]);
		expect(ctx.pending.length).toBe(1);
		let done = false;
		void ctx.pending[0]?.then(() => (done = true));
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(done).toBe(true);
	});

	it("S01 the chart box is emptied and gets one sized div; the instance is kept for disposal", () => {
		const { ctx, box } = fx("p");
		box.append("old", ctx.doc.createElement("i"));
		renderChartInto(ctx, box, chart({ series: [] }));
		expect(box.children.length).toBe(1);
		expect(box.textContent).toBe("");
		const div = box.firstElementChild as HTMLElement;
		expect(div.style.width).toBe("320px");
		expect(div.style.height).toBe("180px");
		expect(ctx.charts.length).toBe(1);
		expect(ctx.problems).toEqual([]);
		expect((ctx.charts[0] as unknown as { args: unknown[] }).args.slice(1)).toEqual([null, { renderer: "canvas" }]);
		expect((ctx.charts[0] as unknown as { args: unknown[] }).args[0]).toBe(div);
	});

	it("S01 a failing init or setOption shows the error text and reports a problem, without throwing", () => {
		initError = new Error("no canvas");
		const a = fx("p");
		renderChartInto(a.ctx, a.box, chart({}));
		initError = null;
		expect(a.box.firstElementChild?.textContent).toBe("option error: no canvas");
		expect(a.ctx.problems).toEqual([{ kind: "chart", elementId: "c1", message: "no canvas" }]);
		expect(a.ctx.charts.length).toBe(0);
		expect(a.ctx.pending.length).toBe(0);

		setOptionError = new Error("bad option");
		const b = fx("p");
		renderChartInto(b.ctx, b.box, chart({}));
		setOptionError = null;
		expect(b.box.firstElementChild?.textContent).toBe("option error: bad option");
		expect(b.ctx.problems).toEqual([{ kind: "chart", elementId: "c1", message: "bad option" }]);
		expect(b.ctx.charts.length).toBe(1);
	});
});

describe("S01 map names", () => {
	const maps = (): Rec => ({ R1: GEO(5), Broken: "not json", toString: GEO(1) });

	it("S01 a map the deck holds is registered under the render's prefix and the option is renamed to match", () => {
		const op = drawn("pa", { geo: [{ map: "R1" }], series: [{ type: "map", map: "R1" }] }, maps());
		expect(sub(op, "series", 0, "map")).toBe("pa:R1");
		expect(sub(op, "geo", 0, "map")).toBe("pa:R1");
		expect(getMap("pa:R1")).toBeDefined();
		expect(getMap("R1")).toBeUndefined();
	});

	it("S01 a single geo object is renamed like a list of them", () => {
		const op = drawn("pb", { geo: { map: "R1" } }, maps());
		expect(sub(op, "geo", "map")).toBe("pb:R1");
		expect(getMap("pb:R1")).toBeDefined();
	});

	it("S01 two renders with different prefixes keep their own geometry under the same map name", () => {
		drawn("ia", { geo: { map: "R1" } }, { R1: GEO(5) });
		drawn("ib", { geo: { map: "R1" } }, { R1: GEO(7) });
		const x = (prefix: string): unknown => sub(getMap(`${prefix}:R1`), "geoJSON", "features", 0, "geometry", "coordinates", 0, 1, 0);
		expect([x("ia"), x("ib")]).toEqual([5, 7]);
	});

	it("S01 a name the deck does not hold, an invalid map, and names that exist only on the prototype are left alone", () => {
		const op = drawn(
			"pc",
			{ geo: [{ map: "missing" }, { map: "Broken" }, { map: "constructor" }, { map: "valueOf" }, { map: 5 }, { map: null }, {}, "text", null], series: [{ type: "map", map: "toString" }] },
			maps(),
		);
		expect((sub(op, "geo") as Rec[]).slice(0, 4).map((g) => g.map)).toEqual(["missing", "Broken", "constructor", "valueOf"]);
		expect((sub(op, "geo") as Rec[]).slice(4, 7)).toEqual([{ map: 5 }, { map: null }, {}]);
		expect(getMap("pc:Broken")).toBeUndefined();
		expect(getMap("pc:missing")).toBeUndefined();
		// "toString" is an own entry of this deck's maps here, so it is a real name.
		expect(sub(op, "series", 0, "map")).toBe("pc:toString");
	});

	it("S01 a map name that is not text is not looked up, even when the deck holds a map with that number as its name", () => {
		const op = drawn("pg", { geo: [{ map: 5 }, { map: ["R1"] }], series: [{ type: "map", map: 5 }] }, { 5: GEO(2), R1: GEO(2) });
		expect(sub(op, "geo")).toEqual([{ map: 5 }, { map: ["R1"] }]);
		expect(sub(op, "series", 0, "map")).toBe(5);
		expect(getMap("pg:5")).toBeUndefined();
	});

	it("S01 only series of type map are renamed", () => {
		const op = drawn("pd", { series: [{ type: "bar", map: "R1" }, { type: "map", map: "R1" }, { type: "scatter", map: "R1" }, { map: "R1" }, "x", null] }, maps());
		expect((sub(op, "series") as unknown[]).map((s) => (s as Rec | null)?.map)).toEqual(["R1", "pd:R1", "R1", "R1", undefined, undefined]);
	});

	it("S01 a deck without maps leaves every name alone, and an option that is not an object is passed on", () => {
		expect(sub(drawn("pe", { geo: { map: "R1" }, series: [{ type: "map", map: "R1" }] }), "geo", "map")).toBe("R1");
		expect(sub(drawn("pe", { geo: { map: "R1" } }, {}), "geo", "map")).toBe("R1");
		expect(drawn("pe", "text")).toBe("text");
		expect(drawn("pe", null)).toBeNull();
		expect(drawn("pe", [{ geo: { map: "R1" } }], maps())).toEqual([{ geo: { map: "R1" } }]);
	});

	it("S01 a map named __proto__ in the deck is registered as an ordinary name", () => {
		const own: Rec = {};
		Object.defineProperty(own, "__proto__", { value: GEO(3), enumerable: true, configurable: true, writable: true });
		const op = drawn("pf", { geo: { map: "__proto__" } }, own);
		expect(sub(op, "geo", "map")).toBe("pf:__proto__");
	});
});
