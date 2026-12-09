// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { isElement, isHtml, isInput, isNode, isSelect, isTextArea } from "../../src/editor/realm";

// T01: the node checks tell by the node itself, so a node of another window (a pop-out window's
// document makes its own) is recognised like one of this window.

describe("T01 node checks that do not depend on which window made the node", () => {
	const other = new Window().document as unknown as Document;
	for (const [where, doc] of [["this window", document], ["another window", other]] as const) {
		it(`T01 elements made by ${where} are recognised by what they are`, () => {
			const div = doc.createElement("div");
			expect([isNode(div), isElement(div), isHtml(div), isInput(div)]).toEqual([true, true, true, false]);
			expect([isInput(doc.createElement("input")), isSelect(doc.createElement("select")), isTextArea(doc.createElement("textarea"))]).toEqual([true, true, true]);
			expect([isInput(doc.createElement("select")), isSelect(doc.createElement("input")), isTextArea(doc.createElement("input"))]).toEqual([false, false, false]);
		});
	}

	it("T01 a text node is a node but not an element, and an svg element is an element but not an html one", () => {
		const text = document.createTextNode("x");
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
		expect([isNode(text), isElement(text)]).toEqual([true, false]);
		expect([isElement(svg), isHtml(svg)]).toEqual([true, false]);
	});

	it("T01 things that are not nodes are not recognised", () => {
		for (const x of [null, undefined, 3, "div", {}, { nodeType: "1" }]) expect([isNode(x), isElement(x), isHtml(x)]).toEqual([false, false, false]);
	});
});
