// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { editNode, editPos, parasFromDom, readTextSel } from "../../src/core/render/text-dom";
import type { Paragraph, Run } from "../../src/core/model/types";

const S = (text: string, extra: Partial<Run> = {}): Run => ({ text, bold: false, italic: false, color: "1A1A1A", sizePt: 18, ...extra });

afterEach(() => {
	document.body.replaceChildren();
});

/** A text block as the renderer draws it: one div per paragraph, one span per run, "p:r" keys. */
function block(paras: { runs: string[]; bullet?: string; empty?: boolean }[]): HTMLDivElement {
	const t = document.createElement("div");
	t.className = "txt";
	paras.forEach((p, pi) => {
		const d = document.createElement("div");
		d.dataset.p = String(pi);
		if (p.bullet !== undefined) {
			const mk = document.createElement("span");
			mk.dataset.mk = "1";
			mk.textContent = p.bullet;
			d.appendChild(mk);
		}
		if (p.empty) {
			const br = document.createElement("br");
			br.dataset.mk = "1";
			d.appendChild(br);
		}
		p.runs.forEach((r, ri) => {
			const sp = document.createElement("span");
			sp.dataset.r = `${String(pi)}:${String(ri)}`;
			sp.textContent = r;
			d.appendChild(sp);
		});
		t.appendChild(d);
	});
	document.body.appendChild(t);
	return t;
}
const textOf = (root: Element, p: number, r: number) => root.querySelector(`[data-r="${String(p)}:${String(r)}"]`)?.firstChild as Text;

describe("positions in the edited text", () => {
	it("K13 editPos counts characters from the start of the paragraph and skips bullets", () => {
		const t = block([{ runs: ["First"] }, { runs: ["Second ", "bold"], bullet: "•" }]);
		expect(editPos(t, textOf(t, 1, 1), 2)).toEqual({ p: 1, o: 9 });
		expect(editPos(t, textOf(t, 0, 0), 0)).toEqual({ p: 0, o: 0 });
		const div1 = t.children[1] as HTMLElement;
		expect(editPos(t, div1, 2)).toEqual({ p: 1, o: 7 });
		expect(editPos(t, div1, div1.childNodes.length)).toEqual({ p: 1, o: 11 });
		expect(editPos(t, document.body, 0)).toBeNull();
	});

	it("K13 editNode finds the text node and offset of a position, the left run at a boundary", () => {
		const t = block([{ runs: ["ab", "cd"], bullet: "1." }]);
		expect(editNode(t, 0, 2)).toEqual({ node: textOf(t, 0, 0), offset: 2 });
		expect(editNode(t, 0, 3)).toEqual({ node: textOf(t, 0, 1), offset: 1 });
		expect(editNode(t, 0, 0)).toEqual({ node: textOf(t, 0, 0), offset: 0 });
		expect(editNode(t, 3, 0)).toBeNull();
	});

	it("K13 editNode in an empty paragraph points after its placeholder", () => {
		const t = block([{ runs: [], empty: true }]);
		const div = t.children[0] as HTMLElement;
		expect(editNode(t, 0, 0)).toEqual({ node: div, offset: 1 });
	});

	it("K13 readTextSel reads a range, and a select-all range whose ends sit on the block itself", () => {
		const t = block([{ runs: ["Hello"] }, { runs: ["Second ", "bold"] }]);
		expect(readTextSel(t, { startContainer: textOf(t, 0, 0), startOffset: 1, endContainer: textOf(t, 1, 1), endOffset: 3 })).toEqual({ p0: 0, o0: 1, p1: 1, o1: 10 });
		expect(readTextSel(t, { startContainer: t, startOffset: 0, endContainer: t, endOffset: 2 })).toEqual({ p0: 0, o0: 0, p1: 1, o1: 11 });
		expect(readTextSel(t, { startContainer: document.body, startOffset: 0, endContainer: t, endOffset: 1 })).toBeNull();
	});
});

describe("reading the edited text back into paragraphs", () => {
	const src = (): Paragraph[] => [
		{ align: "center", spaceAfter: 4, runs: [S("First", { sizePt: 20 })] },
		{ align: "left", runs: [S("Second ", { sizePt: 16 }), S("bold", { sizePt: 16, bold: true })] },
	];

	it("K13 takes each span's style from the source run its key names, even after the span moved", () => {
		const t = block([{ runs: ["First"] }, { runs: ["Second ", "bold"] }]);
		const bold = t.querySelector('[data-r="1:1"]') as HTMLElement;
		t.children[0]?.appendChild(bold);
		textOf(t, 0, 0).data = "Fir";
		const ps = parasFromDom(t, src());
		expect(ps[0]).toEqual({ align: "center", spaceAfter: 4, runs: [S("Fir", { sizePt: 20 }), S("bold", { sizePt: 16, bold: true })] });
		expect(ps[1]).toEqual({ align: "left", runs: [S("Second ", { sizePt: 16 })] });
	});

	it("K13 text without a run key takes the style of the text before it, or of the paragraph's first run", () => {
		const t = block([{ runs: ["a"] }, { runs: [] }]);
		t.children[0]?.appendChild(document.createTextNode("b"));
		t.children[1]?.appendChild(document.createTextNode("c"));
		const ps = parasFromDom(t, src());
		expect(ps.map((p) => p.runs)).toEqual([[S("ab", { sizePt: 20 })], [S("c", { sizePt: 16 })]]);
	});

	it("K13 a <br> inside a paragraph splits it, bullets and placeholders are not text", () => {
		const t = block([{ runs: ["ab"], bullet: "•" }, { runs: [], empty: true }]);
		const sp = t.querySelector('[data-r="0:0"]') as HTMLElement;
		sp.insertBefore(document.createElement("br"), sp.firstChild?.nextSibling ?? null);
		sp.appendChild(document.createTextNode("cd"));
		const ps = parasFromDom(t, src());
		expect(ps.map((p) => p.runs.map((r) => r.text))).toEqual([["ab"], ["cd"], [""]]);
		expect(ps[1]?.align).toBe("center");
		expect(ps[2]?.runs).toEqual([S("", { sizePt: 16 })]);
	});

	it("K13 an emptied block is one empty paragraph styled like the source's first run", () => {
		const t = block([{ runs: [] }, { runs: [] }]);
		const ps = parasFromDom(t, src());
		expect(ps).toEqual([{ align: "center", spaceAfter: 4, runs: [S("", { sizePt: 20 })] }]);
		const bare = block([]);
		bare.appendChild(document.createElement("br"));
		expect(parasFromDom(bare, src())).toEqual([{ align: "center", runs: [S("", { sizePt: 20 })] }]);
	});

	it("K13 paragraphs without a paragraph key (made by the browser) take the previous one's", () => {
		const t = block([{ runs: ["a"] }]);
		const d = document.createElement("div");
		d.appendChild(document.createTextNode("new"));
		t.appendChild(d);
		const ps = parasFromDom(t, src());
		expect(ps[1]).toEqual({ align: "center", spaceAfter: 4, runs: [S("new", { sizePt: 20 })] });
	});
});
