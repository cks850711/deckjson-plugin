// @vitest-environment happy-dom
/* K83: what Chrome puts at the end of an edited cell to show an empty last line, a second "\n" or a <br>, is no
 * character of the cell; behind the editor's own mark every "\n" is one. */
import { describe, expect, it } from "vitest";
import { cellOffset, cellPoint, fillCellEdit, runsFromCell } from "../../src/core/render/cell-dom";
import type { Run } from "../../src/core/model/types";

const RED: Run = { text: "ab", color: "C00000" };

/** A block with `html` in it, as Chrome leaves it. */
function block(...children: (string | HTMLElement)[]): HTMLDivElement {
	const root = document.createElement("div");
	root.append(...children);
	return root;
}
const span = (text: string): HTMLElement => {
	const s = document.createElement("span");
	s.dataset.r = "0";
	s.textContent = text;
	return s;
};
const read = (root: HTMLElement): string => runsFromCell(root, [RED]).map((r) => r.text).join("");

describe("K83 the last line break of an edited cell", () => {
	it.each([
		["one break after a text", () => block(span("ab\n\n")), "ab\n"],
		["two breaks", () => block(span("ab\n\n\n")), "ab\n\n"],
		["a break in an empty cell", () => block(span(""), "\n\n"), "\n"],
		["the second one in a text of its own", () => block(span("ab\n"), "\n"), "ab\n"],
		["a <br> of Chrome's behind the break", () => block(span("ab\n"), document.createElement("br")), "ab\n"],
		["no break at the end", () => block(span("a\nb")), "a\nb"],
	])("K83 %s is read as it shows", (_what, make, want) => {
		expect(read(make())).toBe(want);
	});

	it("K83 behind the editor's own mark nothing is left out", () => {
		const root = document.createElement("div");
		fillCellEdit(document, root, [{ ...RED, text: "ab\n\n" }]);
		expect(read(root)).toBe("ab\n\n");
	});

	it("K83 the caret goes in front of it, and a place behind it counts as the end", () => {
		const root = block(span("ab\n\n"));
		const text = root.firstChild?.firstChild as Text;
		expect(cellPoint(root, 3)).toEqual({ node: text, offset: 3 });
		expect(cellPoint(root, 99)).toEqual({ node: text, offset: 3 });
		expect(cellOffset(root, text, 3)).toBe(3);
		expect(cellOffset(root, text, 4)).toBe(3);
		expect(cellOffset(root, root, 1)).toBe(3);
	});
});
