// @vitest-environment happy-dom
/* K90: something of the host's file list dropped on the very text, or the very table cell, being edited. Its address
 * never goes into the text. A picture ends the edit, keeping what was typed, and goes in where it was dropped;
 * anything else changes nothing, and the edit goes on. */
import { describe, expect, it } from "vitest";
import { droppedText } from "../../src/core/model/text-input";
import { editCellAgain } from "../../src/editor/cell-enter";
import type { DraggedImage } from "../../src/editor/index";
import { startTextEdit } from "../../src/editor/text-edit";
import { dropEvent, els, file, last, open, role, useFakeImage, wait, type Harness } from "./image-helpers";
useFakeImage();
const ADDRESS = "obsidian://open?vault=v&file=a.png";
const png: DraggedImage = { read: () => Promise.resolve(file("400x200")) };
const send = (type: string, target: Element, text = ADDRESS) => {
	const e = Object.assign(dropEvent(type, [], { x: 120, y: 90 }), { dataTransfer: { files: [], types: ["text/plain"], getData: (t: string) => (t === "text/plain" ? text : ""), dropEffect: "none" } });
	target.dispatchEvent(e);
	return e;
};

const TABLE = { id: "tb", type: "table", x: 500, y: 300, colW: [100, 100], rowH: [40], cells: [[{ text: "A" }, { text: "B" }]] };
const KINDS = {
	"text box": {
		start: async (h: Harness) => {
			startTextEdit(h.ed, h.ed.elements()[0] as never);
			await wait();
			return h.ed.textEdit?.root as HTMLElement;
		},
		text: (h: Harness) => (els(h.ed)[0] as unknown as { paras: { runs: { text: string }[] }[] }).paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n"),
	},
	"table cell": {
		start: async (h: Harness) => {
			h.ed.elements().push(JSON.parse(JSON.stringify(TABLE)) as never);
			await h.ed.render();
			editCellAgain(h.ed, { id: "tb", r: 0, c: 0, run: { stepped: false } });
			await wait();
			return h.ed.cellEdit?.root as HTMLElement;
		},
		text: (h: Harness) => (els(h.ed).find((e) => e.id === "tb") as unknown as typeof TABLE).cells[0]?.[0]?.text,
	},
};
/** What the browser does when a character is typed at the end. */
function type(root: HTMLElement, text: string): void {
	const walker = document.createTreeWalker(root, 4);
	(walker.nextNode() as Text).data += text;
	root.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
}

describe("K90 dropped on the very text being edited", () => {
	it("K90 a note: the text stays as it was", async () => {
		const h = await open({ services: { draggedImage: () => null } });
		startTextEdit(h.ed, h.ed.elements()[0] as never);
		await wait();
		const root = h.ed.textEdit?.root as HTMLElement;
		expect(root).toBeTruthy();
		const before = JSON.stringify(els(h.ed));
		send("dragover", root);
		send("drop", root);
		await wait();
		expect(JSON.stringify(els(h.ed))).toBe(before);
	});

	it("K90 a picture, onto text edited in a pop-out window after the main window has taken the focus: the text stays as it was", async () => {
		const h = await open({ services: { draggedImage: () => png } });
		startTextEdit(h.ed, h.ed.elements()[0] as never);
		await wait();
		const root = h.ed.textEdit?.root as HTMLElement;
		const before = JSON.stringify(els(h.ed)[1]);
		/* The window loses the focus: the browser sends blur and focusout, document.activeElement stays. */
		root.dispatchEvent(new FocusEvent("blur"));
		root.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
		await wait();
		expect(h.ed.editing).toBe("t1");
		send("drop", root);
		await wait();
		expect(KINDS["text box"].text(h)).toBe("A");
		expect(JSON.stringify(els(h.ed)[1])).toBe(before);
		expect(els(h.ed)).toHaveLength(3);
		expect(last(h.ed).type).toBe("image");
	});

	describe.each(Object.entries(KINDS))("in a %s", (_name, kind) => {
		it("K90 a picture: what was typed is kept, the picture goes in where it was dropped, each a step of its own", async () => {
			const h = await open({ services: { draggedImage: () => png } });
			const root = await kind.start(h);
			const count = els(h.ed).length;
			type(root, "bc");
			send("dragover", root);
			expect(send("drop", root).defaultPrevented).toBe(true);
			await wait();
			expect(h.ed.editing).toBeNull();
			expect(kind.text(h)).toBe("Abc");
			expect(els(h.ed)).toHaveLength(count + 1);
			expect(last(h.ed)).toMatchObject({ type: "image", x: 120, y: 90, w: 200, h: 100 });
			expect(JSON.stringify(h.ed.deck)).not.toContain("obsidian:");
			h.ed.undo();
			expect(els(h.ed)).toHaveLength(count);
			expect(kind.text(h)).toBe("Abc");
			h.ed.undo();
			expect(kind.text(h)).toBe("A");
		});

		it("K90 a picture that cannot be read: one message, and what was typed is kept", async () => {
			const notices: string[] = [];
			const h = await open({ services: { draggedImage: () => ({ read: () => Promise.resolve(null) }), notify: (m) => void notices.push(m) } });
			const root = await kind.start(h);
			const count = els(h.ed).length;
			type(root, "bc");
			send("drop", root);
			await wait();
			expect(notices).toHaveLength(1);
			expect(kind.text(h)).toBe("Abc");
			expect(els(h.ed)).toHaveLength(count);
		});

		it.each([ADDRESS, `${ADDRESS}\nobsidian://open?vault=v&file=b%20c.md`])("K90 what is no picture: nothing goes in and the edit goes on (%s)", async (text) => {
			const h = await open({ services: { draggedImage: () => null } });
			const root = await kind.start(h);
			type(root, "bc");
			const { editing } = h.ed;
			const before = root.textContent;
			expect(send("drop", root, text).defaultPrevented).toBe(true);
			await wait();
			expect(h.ed.editing).toBe(editing);
			expect((h.ed.textEdit ?? h.ed.cellEdit)?.root).toBe(root);
			expect(root.textContent).toBe(before);
			h.ed.undo();
			expect(kind.text(h)).toBe("A");
		});

		it("K90 text from another program goes in as before", async () => {
			const h = await open({ services: { draggedImage: () => null } });
			const root = await kind.start(h);
			send("drop", root, "see obsidian://open?vault=v");
			await wait();
			expect(h.ed.editing).not.toBeNull();
			h.ed.snapshot();
			expect(kind.text(h)).toContain("see obsidian://open?vault=v");
		});
	});

	it("K90 beside the text being edited a picture goes in, as a file does, and the edit ends", async () => {
		const h = await open({ services: { draggedImage: () => png } });
		await KINDS["text box"].start(h);
		const before = els(h.ed).length;
		expect(send("drop", role(h.root, "slide")).defaultPrevented).toBe(true);
		await wait();
		expect(h.ed.editing).toBeNull();
		expect([els(h.ed).length, last(h.ed).type]).toEqual([before + 1, "image"]);
	});
});

describe("K90 the text of a drop", () => {
	const of = (text: string) => droppedText({ getData: () => text });
	it("K90 the addresses of files are none", () => {
		expect(of(ADDRESS)).toBe("");
		expect(of(`${ADDRESS}\r\n${ADDRESS}\n`)).toBe("");
	});
	it("K90 everything else is what a paste takes", () => {
		for (const text of ["", "\n", "a\nb", `${ADDRESS}\nb`, `${ADDRESS} b`, "obsidian://", "https://example.com/obsidian://open?a"]) expect(of(text)).toBe(text);
		expect(droppedText(null)).toBe("");
	});
});
