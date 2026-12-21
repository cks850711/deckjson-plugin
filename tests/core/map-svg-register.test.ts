// @vitest-environment happy-dom
import { getMap } from "echarts/dist/echarts.esm.min.mjs";
import { describe, expect, it, vi } from "vitest";
import type { ChartElement } from "../../src/core/model/types";
import type { RenderContext } from "../../src/core/render/context";
import { renderChartInto } from "../../src/core/render/chart";
import { makeDoc } from "./markup-dom";

// S07: the second line of defence. renderChartInto() is handed maps that never went through the
// normalization (a caller that skips it, a future code path), and a map that ECharts would read as
// an SVG map must still not be registered. ECharts is replaced by a recorder for init(); registerMap()
// and getMap() stay real, so what ends up registered is what the test looks at.

const options: unknown[] = [];
vi.mock("echarts/dist/echarts.esm.min.mjs", async (importOriginal) => ({
	...(await importOriginal<typeof import("echarts/dist/echarts.esm.min.mjs")>()),
	init: () => ({
		dispose: () => undefined,
		on: (_ev: string, fn: () => void) => fn(),
		setOption: (option: unknown) => options.push(option),
	}),
}));

type Rec = Record<string, unknown>;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="https://tracker.example.invalid/q.png"/></svg>';
const GEO: Rec = { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "A" }, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] };

function drawn(prefix: string, option: unknown, maps: Rec): Rec {
	const doc = makeDoc();
	const ctx = {
		doc,
		win: { setTimeout: (fn: () => void) => fn },
		deck: { maps },
		idPrefix: prefix,
		labels: { optionError: (m: string) => `option error: ${m}` },
		elementId: "c1",
		pending: [] as Promise<void>[],
		problems: [] as unknown[],
		charts: [] as { dispose(): void }[],
	} as unknown as RenderContext;
	renderChartInto(ctx, doc.createElement("div"), { id: "c1", type: "chart", x: 0, y: 0, w: 320, h: 180, option } as unknown as ChartElement);
	return options[options.length - 1] as Rec;
}

describe("S07 renderChartInto and a map that is not GeoJSON", () => {
	it.each(["svg", "geoJson", "geoJSON"])("S07 a map with a %s field is not registered and its name is left as written", (key) => {
		const op = drawn(`reg-${key}`, { series: [{ type: "map", map: "m" }], geo: { map: "m" } }, { m: { ...GEO, [key]: SVG } });
		expect(getMap(`reg-${key}:m`)).toBeUndefined();
		expect((op.series as Rec[])[0]?.map).toBe("m");
		expect((op.geo as Rec).map).toBe("m");
	});

	it("S07 a plain GeoJSON map is registered under the prefixed name, as before", () => {
		const op = drawn("reg-ok", { series: [{ type: "map", map: "m" }] }, { m: GEO });
		expect((op.series as Rec[])[0]?.map).toBe("reg-ok:m");
		expect(getMap("reg-ok:m")).toBeDefined();
	});
});
