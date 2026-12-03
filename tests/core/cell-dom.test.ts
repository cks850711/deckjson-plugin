// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cellOffset, cellPoint, cellSelOf, fillCellEdit, runsFromCell, styleCellRoot } from "../../src/core/render/cell-dom";
import type { Run } from "../../src/core/model/types";

const R = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 12, ...extra });

afterEach(() => {
	document.body.replaceChildren();
});

/** The edited block of a cell, drawn from `runs` the way the editor does. */
function block(runs: Run[]): HTMLDivElement {
	const root = document.createElement("div");
	fillCellEdit(document, root, runs);
	document.body.appendChild(root);
	return root;
}

const spans = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>("[data-r]"));

describe("K21 drawing the edited cell", () => {
	it("K21 every run is a span keyed by its index and styled like the resting cell", () => {
		const root = block([R("ab", { sizePt: 24, color: "C00000", bold: true }), R("cd", { underline: true })]);
		expect(spans(root).map((s) => [s.dataset.r, s.textContent])).toEqual([["0", "ab"], ["1", "cd"]]);
		expect(spans(root)[0]?.style.fontSize).toBe(`${(24 * 96) / 72}px`);
		expect(spans(root)[0]?.classList.contains("isB")).toBe(true);
		expect(spans(root)[1]?.style.textDecoration).toBe("underline");
	});

	it("K21 an empty cell, or text that ends with a line break, ends with a placeholder that is not a character", () => {
		const empty = block([R("")]);
		expect(empty.querySelector('br[data-mk="1"]')).not.toBeNull();
		expect(spans(empty)).toHaveLength(1);
		expect(block([R("ab\n")]).querySelector('br[data-mk="1"]')).not.toBeNull();
		expect(block([R("ab")]).querySelector("br")).toBeNull();
	});

	it("K21 the block itself carries the size and colour of the first run, and nothing that would spread to the others", () => {
		const root = block([R("ab")]);
		styleCellRoot(root, R("ab", { sizePt: 24, color: "C00000", bold: true, underline: true, highlight: "FFFF00", sup: true, charSpacing: 2 }));
		expect(root.style.fontSize).toBe(`${(24 * 96) / 72}px`);
		expect(root.style.color.toLowerCase()).toBe("#c00000");
		expect(root.classList.contains("isB")).toBe(false);
		expect(root.style.textDecoration).toBe("");
		expect(root.style.background).toBe("");
		expect(root.style.letterSpacing).toBe("");
	});
});

describe("K21 characters and positions in the edited cell", () => {
	it("K21 a position in a text node counts the characters before it, across spans", () => {
		const root = block([R("Hello "), R("world", { bold: true })]);
		const t0 = spans(root)[0]?.firstChild as Text;
		const t1 = spans(root)[1]?.firstChild as Text;
		expect(cellOffset(root, t0, 2)).toBe(2);
		expect(cellOffset(root, t1, 0)).toBe(6);
		expect(cellOffset(root, t1, 5)).toBe(11);
		expect(cellOffset(root, root, 0)).toBe(0);
		expect(cellOffset(root, root, root.childNodes.length)).toBe(11);
		expect(cellOffset(root, document.body, 0)).toBeNull();
	});

	it("K21 the placeholder after a final line break is not a character", () => {
		const root = block([R("ab\n")]);
		expect(cellOffset(root, root, root.childNodes.length)).toBe(3);
	});

	it("K21 a character position is the end of the left run where two runs meet", () => {
		const root = block([R("Hello "), R("world", { bold: true })]);
		const at = cellPoint(root, 6);
		expect(at.node).toBe(spans(root)[0]?.firstChild);
		expect(at.offset).toBe(6);
		expect(cellPoint(root, 0)).toEqual({ node: spans(root)[0]?.firstChild, offset: 0 });
		expect(cellPoint(root, 99)).toEqual({ node: spans(root)[1]?.firstChild, offset: 5 });
	});

	it("K21 in a cell without text the position is inside the empty span, not after the placeholder", () => {
		const root = block([R("")]);
		expect(cellPoint(root, 0)).toEqual({ node: spans(root)[0], offset: 0 });
	});

	it("K21 positions and characters agree both ways", () => {
		const root = block([R("one "), R("two", { bold: true }), R("\nthree")]);
		for (let o = 0; o <= 13; o++) {
			const at = cellPoint(root, o);
			expect(cellOffset(root, at.node, at.offset)).toBe(o);
		}
	});

	it("K21 select-all gives the whole text, a selection inside it the characters between", () => {
		const root = block([R("Hello "), R("world", { bold: true })]);
		const all = document.createRange();
		all.selectNodeContents(root);
		expect(cellSelOf(root, all)).toEqual({ o0: 0, o1: 11 });
		const part = document.createRange();
		part.setStart(spans(root)[0]?.firstChild as Text, 3);
		part.setEnd(spans(root)[1]?.firstChild as Text, 2);
		expect(cellSelOf(root, part)).toEqual({ o0: 3, o1: 8 });
		const out = document.createRange();
		out.selectNodeContents(document.body);
		expect(cellSelOf(root, out)).toBeNull();
	});

	it("K21 a line break that is not the last thing counts as one character", () => {
		const root = block([R("ab")]);
		root.appendChild(document.createElement("br"));
		root.appendChild(document.createTextNode("cd"));
		expect(cellOffset(root, root.lastChild as Text, 1)).toBe(4);
		expect(cellPoint(root, 3)).not.toBeNull();
	});
});

describe("K21 reading the edited cell back into runs", () => {
	const SRC = [R("Hello ", { sizePt: 24, color: "C00000" }), R("world", { bold: true })];

	it("K21 each text takes the style of the run its span was drawn from, however the browser moved it", () => {
		const root = block(SRC);
		const sp = spans(root);
		sp[0]?.appendChild(document.createTextNode("!"));
		const out = runsFromCell(root, SRC);
		expect(out.map((r) => [r.text, r.sizePt, r.bold])).toEqual([["Hello ", 24, false], ["!", 24, false], ["world", 12, true]]);
	});

	it("K21 text the browser put outside every span takes the style of the text on its left, or the first run's at the start", () => {
		const root = block(SRC);
		root.insertBefore(document.createTextNode(">>"), root.firstChild);
		root.appendChild(document.createTextNode("!!"));
		const out = runsFromCell(root, SRC);
		expect(out.map((r) => [r.text, r.sizePt, r.bold])).toEqual([[">>", 24, false], ["Hello ", 24, false], ["world", 12, true], ["!!", 12, true]]);
	});

	it("K21 a line break the browser made is a character, the placeholder at the end is not", () => {
		const root = block([R("ab")]);
		root.appendChild(document.createElement("br"));
		root.appendChild(document.createTextNode("cd"));
		root.appendChild(document.createElement("br"));
		expect(runsFromCell(root, [R("ab")]).map((r) => r.text).join("")).toBe("ab\ncd");
	});

	it("K21 an emptied block gives no runs", () => {
		const root = block(SRC);
		root.replaceChildren();
		expect(runsFromCell(root, SRC)).toEqual([]);
	});

	it("K21 the marks of the block are never read as text", () => {
		const root = block([R("ab\n")]);
		expect(runsFromCell(root, [R("ab\n")]).map((r) => r.text).join("")).toBe("ab\n");
	});
});
