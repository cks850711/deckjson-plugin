// @vitest-environment happy-dom
/* K76: Return, Shift+Return and a paste go in where the caret is, also after a browser's own editing has changed the
 * paragraphs of the block: Backspace in an empty box makes Chrome remove the last paragraph div, and what is typed
 * then stands in the block itself; a deleted paragraph leaves the keys of the ones after it as they were. */
import { describe, expect, it } from "vitest";
import { cleanUpBlocks, editing, input, para, setRange, type Rec } from "./text-block-helpers";

cleanUpBlocks();

type Editing = Awaited<ReturnType<typeof editing>>;
const STYLE = { sizePt: 28, color: "C00000", bold: true };

/** Backspace in a block with one empty paragraph, as Chrome does it. */
function backspaceEmpty(h: Editing): void {
	h.area().replaceChildren();
	setRange(h.area(), 0);
	input(h.area(), { inputType: "deleteContentBackward" });
	h.ed.handleSelectionChange();
}

const paste = (h: Editing, text: string) => {
	const e = new Event("paste", { bubbles: true, cancelable: true });
	Object.defineProperty(e, "clipboardData", { value: { getData: (t: string) => (t === "text/plain" ? text : ""), types: ["text/plain"], items: [], files: [] } });
	h.area().dispatchEvent(e);
};
const looks = (h: Editing) => h.elParas().map((p) => p.runs.map((r) => ({ sizePt: r.sizePt, color: r.color, bold: r.bold })));
/** Puts text in the block itself, where Chrome types after it has removed the last paragraph. */
function loose(h: Editing, text: string): Text {
	const doc = h.area().ownerDocument;
	const outer = doc.createElement("i"); // Chrome uses <font>
	const t = doc.createTextNode(text);
	outer.appendChild(doc.createElement("span")).appendChild(t);
	h.area().replaceChildren(outer);
	setRange(t, text.length);
	return t;
}

describe("K76 an empty box after Backspace", () => {
	it.each([["Return", {}], ["Shift+Return", { shiftKey: true }]])("K76 %s after typing starts a new paragraph, in the style of the box", async (_n, init) => {
		const h = await editing([para("", { align: "right" }, STYLE)]);
		backspaceEmpty(h);
		h.type("b");
		await h.enter(init);
		h.type("c");
		expect(h.texts()).toEqual(["b", "c"]);
		expect(h.elParas().map((p) => p.align)).toEqual(["right", "right"]);
		expect(looks(h)).toEqual([[STYLE], [STYLE]]);
	});

	it("K76 a paste goes in, of one line and of several", async () => {
		const h = await editing([para("")]);
		backspaceEmpty(h);
		paste(h, "one");
		expect(h.texts()).toEqual(["one"]);
		backspaceEmpty(h);
		paste(h, "x\ny");
		h.type("!");
		expect(h.texts()).toEqual(["x", "y!"]);
	});

	it("K76 what is typed there keeps the look of the box on screen", async () => {
		const h = await editing([para("", { align: "right" }, STYLE)]);
		backspaceEmpty(h);
		const line = h.lines()[0] as HTMLElement;
		expect(line.style.textAlign).toBe("right");
		expect(line.style.color).not.toBe("");
		h.type("b");
		expect(h.lines()).toHaveLength(1);
		expect(line.textContent).toBe("b");
		expect(line.querySelector("br")).toBeNull();
	});

	it("K76 pressing Backspace again and again changes nothing", async () => {
		const h = await editing([para("")]);
		for (let i = 0; i < 3; i++) backspaceEmpty(h);
		await h.enter();
		h.type("z");
		expect(h.texts()).toEqual(["", "z"]);
	});
});

describe("K76 text that stands in the block itself", () => {
	it("K76 is put into a paragraph, with the caret where it was", async () => {
		const h = await editing([para("old", { align: "center" }, STYLE)]);
		const t = loose(h, "new");
		setRange(t, 1);
		input(h.area());
		expect(h.lines()).toHaveLength(1);
		const s = document.getSelection() as Selection;
		expect([s.anchorNode, s.anchorOffset]).toEqual([t, 1]);
		await h.enter();
		expect(h.texts()).toEqual(["n", "ew"]);
		expect(looks(h)).toEqual([[STYLE], [STYLE]]);
	});

	it("K76 pieces side by side are one paragraph, a <br> and a <div> begin another", async () => {
		const h = await editing([para("old")]);
		const doc = document;
		const div = doc.createElement("div");
		div.textContent = "d";
		h.area().replaceChildren(doc.createTextNode("a"), doc.createTextNode("b"), doc.createElement("br"), doc.createTextNode("c"), div);
		input(h.area());
		expect(h.texts()).toEqual(["ab", "c", "d"]);
		expect(h.lines().map((l) => l.textContent)).toEqual(["ab", "c", "d"]);
	});

	it("K76 an input method is left alone until it is done", async () => {
		const h = await editing([para("")]);
		h.area().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		const t = loose(h, "ㄋ");
		input(h.area());
		h.ed.currentDeck();
		expect(h.area().contains(t)).toBe(true);
		expect(h.lines()).toHaveLength(0);
		t.data = "你";
		setRange(t, 1);
		h.area().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "你" }));
		await new Promise((r) => setTimeout(r, 70)); // sooner, a Return only confirms the composition
		await h.enter();
		h.type("c");
		expect(h.texts()).toEqual(["你", "c"]);
	});
});

describe("K76 below a paragraph the browser has removed", () => {
	/** Joins paragraph 1 to paragraph 0 as Chrome does: its content moves, its div goes. */
	function joined(h: Editing): void {
		const [a, b] = h.lines() as [HTMLElement, HTMLElement];
		a.append(...Array.from(b.childNodes));
		b.remove();
		input(h.area());
	}
	const three = (): Rec[] => [para("abc"), para("de"), para("fg")];

	it("K76 the selection counts the paragraphs as they are now", async () => {
		const h = await editing(three());
		joined(h);
		setRange(h.textOf(1), 1);
		h.ed.handleSelectionChange();
		expect(h.ed.debugState().textSel).toEqual({ p0: 1, o0: 1, p1: 1, o1: 1 });
	});

	it("K76 Return splits the paragraph the caret is in", async () => {
		const h = await editing(three());
		joined(h);
		setRange(h.textOf(1), 1);
		await h.enter();
		h.type("X");
		expect(h.texts()).toEqual(["abcde", "f", "Xg"]);
	});
});
