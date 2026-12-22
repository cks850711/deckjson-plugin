import { describe, expect, it } from "vitest";
import { sameJson } from "../../src/core/model/same-json";

// F02/F05: "is there anything to save" asks sameJson(), which must answer exactly what comparing the two JSON
// texts would: a change called "the same" is an edit that is never written.

const page = (extra: object = {}) => ({ id: "p1", elements: [{ id: "t1", x: 1, text: "a" }], ...extra });

const PAIRS: readonly [string, unknown, unknown][] = [
	["equal decks held apart", { pages: [page()] }, { pages: [page()] }],
	["one character", { pages: [page({ name: "abc" })] }, { pages: [page({ name: "abd" })] }],
	["a number", { x: 1 }, { x: 2 }],
	["a number against its text", { x: 1 }, { x: "1" }],
	["null against an empty object", { x: null }, { x: {} }],
	["an empty list against an empty object", { x: [] }, { x: {} }],
	["a member more", { a: 1 }, { a: 1, b: 2 }],
	["a member less", { a: 1, b: 2 }, { a: 1 }],
	["another name", { a: 1 }, { b: 1 }],
	["members in another order", { a: 1, b: 2 }, { b: 2, a: 1 }],
	["list items exchanged", [1, 2], [2, 1]],
	["a list item more", [1], [1, 1]],
	["an undefined member is not there", { a: 1, b: undefined }, { a: 1 }],
	["a function member is not there", { a: 1, b: () => 0 }, { a: 1 }],
	["undefined in a list counts as null", [undefined], [null]],
	["a hole in a list counts as null", new Array<unknown>(1), [null]],
	["a number that is not finite counts as null", { a: NaN, b: Infinity }, { a: null, b: null }],
	["minus zero is zero", { a: -0 }, { a: 0 }],
	["false against nothing", { a: false }, {}],
	["null against nothing", { a: null }, {}],
	["dates by their text", { at: new Date(0) }, { at: "1970-01-01T00:00:00.000Z" }],
	["another date", { at: new Date(0) }, { at: new Date(1) }],
	["a deep difference", { a: [{ b: [{ c: "x" }] }] }, { a: [{ b: [{ c: "y" }] }] }],
];

describe("F02 comparing two decks as JSON would", () => {
	it.each(PAIRS)("F02 %s", (_name, a, b) => {
		const expected = JSON.stringify(a) === JSON.stringify(b);
		expect(sameJson(a, b)).toBe(expected);
		expect(sameJson(b, a)).toBe(expected);
	});

	it("F05 long strings that differ only in one character in the middle are a change", () => {
		const long = "A".repeat(100_000);
		const other = `${long.slice(0, 50_000)}B${long.slice(50_001)}`;
		expect(sameJson({ dataUrl: long }, { dataUrl: other })).toBe(false);
		expect(sameJson({ dataUrl: long }, { dataUrl: "A".repeat(100_000) })).toBe(true);
	});
});
