import { describe, expect, it } from "vitest";
import { cellRange, elementRange } from "../../src/core/model/json-locate";

// K38: finding an element, or a table cell, in the text of the page's JSON.

const page = {
	id: "p1",
	elements: [
		{ id: "a", type: "text", paras: [{ runs: [{ text: 'braces { in } text and "quotes" \\' }] }] },
		{ id: "t", type: "table", cells: [[{ text: "A1" }, { text: "}A2{" }], [{ text: "B1" }, { text: "B2", covered: true }]] },
		{ id: "z", type: "shape", note: { id: "inner" } },
	],
};
const text = JSON.stringify(page, null, 1);
const part = (r: [number, number] | null): string => (r ? text.slice(r[0], r[1]) : "");

describe("K38 the object of an element in the text", () => {
	it("K38 is the whole braces of that element and parses back to it", () => {
		for (const el of page.elements) expect(JSON.parse(part(elementRange(text, el.id)))).toEqual(el);
	});

	it("K38 braces and quotes inside the strings of other elements do not shift it", () => {
		expect(JSON.parse(part(elementRange(text, "t")))).toEqual(page.elements[1]);
	});

	it("K38 the id of the page itself, or an id nested inside an element, is not an element", () => {
		expect(elementRange(text, "p1")).toBeNull();
		expect(elementRange(text, "inner")).toBeNull();
	});

	it("K38 an id that is not there, or text that is not JSON at all, gives nothing and does not throw", () => {
		expect(elementRange(text, "nope")).toBeNull();
		expect(elementRange("{ not json at all", "a")).toBeNull();
		expect(elementRange("", "a")).toBeNull();
		expect(elementRange('{"elements":[{"id":"a"', "a")).toBeNull();
	});

	it("K38 a text that is a bare list of elements works too", () => {
		const list = JSON.stringify(page.elements, null, 1);
		const r = elementRange(list, "z");
		expect(r && JSON.parse(list.slice(r[0], r[1]))).toEqual(page.elements[2]);
	});

	it("K38 an element is found even while the text has been edited to something longer", () => {
		const edited = text.replace('"id": "a"', '"id": "a", "x": 1000');
		const r = elementRange(edited, "z");
		expect(r && JSON.parse(edited.slice(r[0], r[1]))).toEqual(page.elements[2]);
	});
});

describe("K38 the object of a table cell in the text", () => {
	it("K38 is the cell at that row and column", () => {
		expect(JSON.parse(part(cellRange(text, "t", 0, 0)))).toEqual({ text: "A1" });
		expect(JSON.parse(part(cellRange(text, "t", 0, 1)))).toEqual({ text: "}A2{" });
		expect(JSON.parse(part(cellRange(text, "t", 1, 1)))).toEqual({ text: "B2", covered: true });
	});

	it("K38 a row or column that is not there, or an element that is not a table, gives nothing", () => {
		expect(cellRange(text, "t", 2, 0)).toBeNull();
		expect(cellRange(text, "t", 0, 2)).toBeNull();
		expect(cellRange(text, "a", 0, 0)).toBeNull();
		expect(cellRange(text, "nope", 0, 0)).toBeNull();
	});
});
