// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";

/* K13: an empty paragraph is drawn as a placeholder <br data-mk> (not edited, not text). What is on screen must stay
 * one line per paragraph while it is typed into. happy-dom has no layout, so the tests look at what makes the second
 * line in a browser: a caret behind the placeholder (the typed text goes under it), a placeholder left next to text,
 * and the <br> Chrome adds itself to a paragraph it has just emptied. The DOM changes made here are the ones Chrome
 * makes for those keys (measured in Obsidian 1.13.7). */

const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [{ id: "p1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 360, h: 140, paras: [{ align: "left", runs: [{ text: "Title line", sizePt: 20 }] }] }] }],
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const pdown = (target: Element) => {
	for (const type of ["pointerdown", "pointerup"]) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1 }));
};

async function editing() {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck, lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	const box = () => root.querySelector<HTMLElement>('.el[data-id="t1"] .txt') as HTMLElement;
	pdown(box());
	pdown(box());
	await tick();
	const area = () => root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
	const line = (p: number) => area().querySelector<HTMLElement>(`[data-p="${String(p)}"]`) as HTMLElement;
	const input = () => area().dispatchEvent(new InputEvent("input", { bubbles: true }));
	const texts = () => (ed.elements()[0] as unknown as { paras: { runs: { text: string }[] }[] }).paras.map((p) => p.runs.map((r) => r.text).join(""));
	/** Return at the end of paragraph p. */
	async function enter(p: number): Promise<void> {
		const t = line(p).querySelector("[data-r]")?.firstChild as Text;
		caret(t, t.data.length);
		area().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
		await tick();
	}
	return { ed, area, line, input, texts, enter };
}

function caret(node: Node, offset: number): void {
	const r = document.createRange();
	r.setStart(node, offset);
	r.collapse(true);
	const s = document.getSelection() as Selection;
	s.removeAllRanges();
	s.addRange(r);
}

/** A character typed at the caret, as the browser puts it in: at the caret's place among the children. */
function type(ch: string): void {
	const { anchorNode: n, anchorOffset: o } = document.getSelection() as Selection;
	if (!n) throw new Error("no caret");
	if (n.nodeType === 3) {
		(n as Text).insertData(o, ch);
		caret(n, o + ch.length);
		return;
	}
	const t = document.createTextNode(ch);
	n.insertBefore(t, n.childNodes[o] ?? null);
	caret(t, ch.length);
}

const brs = (div: HTMLElement) => Array.from(div.querySelectorAll("br")).map((b) => (b.dataset.mk === undefined ? "br" : "mk"));

describe("K13 one line on screen per paragraph while typing in an empty one", () => {
	it("K13 after Return the caret is in front of the placeholder, and typing leaves no placeholder behind the text", async () => {
		const h = await editing();
		await h.enter(0);
		const s = document.getSelection() as Selection;
		expect([s.anchorNode, s.anchorOffset]).toEqual([h.line(1), 0]);
		type("ab");
		expect(h.line(1).childNodes[0]?.textContent).toBe("ab");
		h.input();
		expect(brs(h.line(1))).toEqual([]);
		expect(h.texts()).toEqual(["Title line", "ab"]);
	});

	it("K13 a paragraph emptied again keeps one line: the browser's own <br> is not a second one", async () => {
		const h = await editing();
		await h.enter(0);
		type("ab");
		h.input();
		h.line(1).replaceChildren(document.createElement("br"));
		caret(h.line(1), 0);
		h.input();
		expect(h.texts()).toEqual(["Title line", ""]);
		expect(brs(h.line(1))).toEqual(["br"]);
	});

	it("K13 a placeholder that ends up next to the browser's <br> or in front of text goes", async () => {
		const h = await editing();
		await h.enter(0);
		h.line(1).appendChild(document.createElement("br"));
		h.input();
		expect(brs(h.line(1))).toEqual(["br"]);
		expect(h.texts()).toEqual(["Title line", ""]);
		await h.enter(0);
		/* Delete at the end of an empty line pulls the next line's text in behind the placeholder. */
		h.line(1).appendChild(document.createTextNode("pulled in"));
		h.input();
		expect(brs(h.line(1))).toEqual([]);
		expect(h.texts()[1]).toBe("pulled in");
	});

	/* Marked as not editable, Chrome puts the caret behind the placeholder when the line below it is removed with
	   Backspace, and another Backspace leaves a <br> outside every paragraph, where Return does nothing. */
	it("K13 the placeholder of an empty line is an ordinary <br>, not a part that cannot be edited", async () => {
		const h = await editing();
		await h.enter(0);
		expect(h.line(1).querySelector<HTMLElement>("br[data-mk]")?.getAttribute("contenteditable")).toBeNull();
	});

	it("K13 Return twice still leaves one empty line between, in the deck and in the editing box", async () => {
		const h = await editing();
		await h.enter(0);
		h.area().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
		await tick();
		type("c");
		h.input();
		expect(h.texts()).toEqual(["Title line", "", "c"]);
		expect(brs(h.line(1))).toEqual(["mk"]);
		expect(brs(h.line(2))).toEqual([]);
	});
});
