import { describe, expect, it } from "vitest";
import { normalizeDeck } from "../../src/core/model/normalize";
import type { Deck } from "../../src/core/model/types";

// R04: normalizing a deck must accept the single-object form of chart series.
// Only normalize() is covered here (Node environment). Drawing the normalized deck with
// renderPage() needs a DOM and is covered in chart-render.test.ts.

const SERIES = { name: "Sales", type: "bar", data: [3, 5, 8] };
const AXES = { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { type: "value" } };

function chart(id: string, option: Record<string, unknown>): Record<string, unknown> {
	return { id, type: "chart", x: 10, y: 10, w: 400, h: 300, option };
}

function deckOf(...extra: Record<string, unknown>[]): Record<string, unknown> {
	const text = { id: "t1", type: "text", x: 0, y: 0, w: 200, h: 40, text: "hello" };
	return { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [text, ...extra] }] };
}

function elementsOf(deck: Deck): Record<string, unknown>[] {
	return (deck.pages[0] as unknown as { elements: Record<string, unknown>[] }).elements;
}

function optionOf(deck: Deck, id: string): Record<string, unknown> {
	const el = elementsOf(deck).find((e) => e.id === id);
	return (el as { option: Record<string, unknown> }).option;
}

describe("chart series forms", () => {
	it("R04 a chart whose series is a single object becomes a list of that one series", () => {
		const input = deckOf(chart("c1", { ...AXES, series: SERIES }));
		const { deck } = normalizeDeck(input);
		const series = optionOf(deck, "c1").series;
		expect(Array.isArray(series)).toBe(true);
		expect(series).toEqual([SERIES]);
	});

	it("R04 the single-object form does not mutate the input", () => {
		const series = { ...SERIES, data: [...SERIES.data] };
		const option = { ...AXES, series };
		const input = deckOf(chart("c1", option));
		const before = JSON.stringify(input);
		const { deck } = normalizeDeck(input);
		expect(JSON.stringify(input)).toBe(before);
		expect(option.series).toBe(series);
		const out = optionOf(deck, "c1").series as unknown[];
		expect(out[0]).not.toBe(series);
	});

	it("R04 the array form is unchanged", () => {
		const second = { name: "Cost", type: "bar", data: [1, 2, 3] };
		const input = deckOf(chart("c1", { ...AXES, series: [SERIES, second] }));
		const { deck } = normalizeDeck(input);
		expect(optionOf(deck, "c1").series).toEqual([SERIES, second]);
	});

	it("R04 a missing series stays missing, as in the reference", () => {
		const input = deckOf(chart("c1", { ...AXES }));
		const { deck } = normalizeDeck(input);
		expect(optionOf(deck, "c1").series).toBeUndefined();
		expect("series" in optionOf(deck, "c1")).toBe(false);
	});

	it.each([["null", null], ["a string", "bar"], ["a number", 3]])("R04 a series that is %s becomes an empty list", (_name, value) => {
		const input = deckOf(chart("c1", { ...AXES, series: value }));
		const { deck } = normalizeDeck(input);
		expect(optionOf(deck, "c1").series).toEqual([]);
	});

	it("R04 the three forms in one deck each keep their own result, and the other elements stay", () => {
		const input = deckOf(
			chart("single", { ...AXES, series: SERIES }),
			chart("array", { ...AXES, series: [SERIES] }),
			chart("missing", { ...AXES }),
		);
		const { deck } = normalizeDeck(input);
		expect(elementsOf(deck).map((e) => e.id)).toEqual(["t1", "single", "array", "missing"]);
		expect(optionOf(deck, "single").series).toEqual([SERIES]);
		expect(optionOf(deck, "array").series).toEqual([SERIES]);
		expect(optionOf(deck, "missing").series).toBeUndefined();
	});

	it("R04 a single-object series is checked like a listed one (map series without its map is reported)", () => {
		const input = deckOf(chart("c1", { series: { type: "map", map: "nowhere", data: [] } }));
		const { report } = normalizeDeck(input);
		expect(report.mapMissing).toEqual(["nowhere"]);
	});
});
