import { describe, expect, it } from "vitest";
import { CHART_TEXT_MAX_CHARS, ChartTextError, parseMapText, parseOptionText, settleOption } from "../../src/core/model/chart-text";
import { emptyReport } from "../../src/core/model/chart";

// C01: what the option JSON page of the chart window accepts as an option, and what it fixes in it.

const code = (f: () => unknown): string => {
	try {
		f();
	} catch (e) {
		return e instanceof ChartTextError ? e.code : `other:${String(e)}`;
	}
	return "none";
};

describe("C01 parseOptionText accepts only an object", () => {
	it("C01 an object is returned as it was written", () => {
		expect(parseOptionText('{"series":[{"type":"bar","data":[1,2]}]}')).toEqual({ series: [{ type: "bar", data: [1, 2] }] });
		expect(parseOptionText("{}")).toEqual({});
	});

	it("C01 JSON that is not an object is refused: a number, a list, null, a string, a boolean", () => {
		for (const text of ["5", "[]", "[{}]", "null", '"x"', "true"]) expect(code(() => parseOptionText(text)), text).toBe("notObject");
	});

	it("C01 a series that is not a list or an object is refused, so is a list with something else in it", () => {
		for (const text of ['{"series":5}', '{"series":null}', '{"series":"bar"}', '{"series":[5]}', '{"series":[{"type":"bar"},null]}', '{"series":[[]]}']) expect(code(() => parseOptionText(text)), text).toBe("badSeries");
		expect(code(() => parseOptionText('{"series":{"type":"bar"}}'))).toBe("none");
		expect(code(() => parseOptionText('{"series":[]}'))).toBe("none");
		expect(code(() => parseOptionText('{"title":{"text":"no series key"}}'))).toBe("none");
	});

	it("C01 a text over the size limit is refused before it is parsed", () => {
		const big = `{"x":"${"a".repeat(CHART_TEXT_MAX_CHARS)}"}`;
		expect(code(() => parseOptionText(big))).toBe("tooLarge");
	});

	it("C01 a text nested too deeply is refused", () => {
		const deep = `${'{"a":'.repeat(60)}1${"}".repeat(60)}`;
		expect(code(() => parseOptionText(deep))).toBe("tooDeep");
		const fine = `${'{"a":'.repeat(20)}1${"}".repeat(20)}`;
		expect(code(() => parseOptionText(fine))).toBe("none");
	});

	it("C01 a text that is not JSON throws the engine's own error, not ours", () => {
		expect(() => parseOptionText('{"series":')).toThrow(SyntaxError);
		expect(() => parseOptionText("")).toThrow(SyntaxError);
	});

	it("C01 strings that look like script or markup stay strings, nothing is evaluated", () => {
		const op = parseOptionText('{"tooltip":{"formatter":"function(p){ globalThis.hit = 1 }"},"title":{"text":"<img src=x onerror=alert(1)>"}}');
		expect((op.tooltip as { formatter: unknown }).formatter).toBe("function(p){ globalThis.hit = 1 }");
		expect((globalThis as { hit?: number }).hit).toBeUndefined();
	});

	it("C01 a key named __proto__ is an own key and does not change the prototype", () => {
		const op = parseOptionText('{"__proto__":{"polluted":true},"series":[]}');
		expect(Object.getPrototypeOf(op)).toBe(Object.prototype);
		expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
	});
});

describe("C01 settleOption repairs the option like opening a deck does", () => {
	const isColor = (v: string): boolean => /^#[0-9a-f]{3,8}$/i.test(v) || v === "red";

	it("C01 a colour without the hash gets one, a single series object becomes a list", () => {
		const op = { series: { type: "bar", itemStyle: { color: "4D9DE0" } } } as Record<string, unknown>;
		const r = settleOption(op, null, isColor);
		expect(r.colorFixed).toBe(1);
		expect(op.series).toEqual([{ type: "bar", itemStyle: { color: "#4D9DE0" } }]);
	});

	it("C01 a colour nobody can read is kept and listed; a map without data and a region without a name are reported", () => {
		const op = { series: [{ type: "bar", itemStyle: { color: "zzz" } }, { type: "map", map: "nope" }, { type: "map", map: "demo", data: [{ name: "East" }, { name: "North" }] }] };
		const maps = { demo: { type: "FeatureCollection", features: [{ properties: { name: "North" } }] } };
		const r = settleOption(op, maps, isColor);
		expect(r.colorBad).toEqual(["color: zzz"]);
		expect(r.mapMissing).toEqual(["nope"]);
		expect(r.mapNameBad).toEqual(["East"]);
	});

	it("C01 a clean option reports nothing and an option without series gains no series key", () => {
		const op = { title: { text: "t" } } as Record<string, unknown>;
		expect(settleOption(op, null, isColor)).toEqual(emptyReport());
		expect("series" in op).toBe(false);
	});
});

describe("C01 parseMapText accepts GeoJSON only", () => {
	it("C01 a feature collection and a geometry collection are accepted", () => {
		expect(parseMapText('{"type":"FeatureCollection","features":[]}')).toEqual({ type: "FeatureCollection", features: [] });
		expect(parseMapText('{"type":"GeometryCollection","geometries":[]}')).toEqual({ type: "GeometryCollection", geometries: [] });
	});

	it("C01 anything else is not a map, and a text over the limit is refused", () => {
		for (const text of ["5", "[]", '{"type":"Feature"}', '{"type":"FeatureCollection"}', "null"]) expect(code(() => parseMapText(text)), text).toBe("notGeo");
		expect(() => parseMapText("{")).toThrow(SyntaxError);
		expect(code(() => parseMapText(" ".repeat(64_000_001)))).toBe("tooLarge");
	});
});
