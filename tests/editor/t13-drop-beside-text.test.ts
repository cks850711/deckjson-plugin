// @vitest-environment happy-dom
/* T13: a picture dropped on the slide beside the text being edited. The drag comes from another window (the file list of
 * the main window while the deck is in a pop-out one, or another program), so the press that started it did not end the
 * edit. The drop does: what was typed is kept, and the picture goes in where it was let go. */
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { editCellAgain } from "../../src/editor/cell-enter";
import { followWindow, type DraggedImage } from "../../src/editor/index";
import { startTextEdit } from "../../src/editor/text-edit";
import { dropEvent, els, file, last, open, role, useFakeImage, wait, type Harness } from "./image-helpers";
useFakeImage();

const png: DraggedImage = { read: () => Promise.resolve(file("400x200")) };
const AT = { x: 600, y: 200 };
type Source = "file list" | "Finder";
type Place = "main window" | "pop-out window" | "pop-out window the editor has followed";

function drop(h: Harness, from: Source, target = role(h.root, "slide"), files = [file("400x200")]): Event {
	const e = dropEvent("drop", from === "Finder" ? files : [], AT);
	if (from === "file list") Object.assign(e, { dataTransfer: { files: [], types: ["text/plain"], getData: () => "obsidian://open?vault=v&file=a.png", dropEffect: "none" } });
	target.dispatchEvent(e);
	return e;
}
/** Opens the deck, moves it to its window and starts an edit in which "bc" is typed behind the "A". */
async function typing(place: Place, what: "text" | "cell" = "text"): Promise<Harness> {
	const h = await open({ services: { draggedImage: () => png, inPopout: () => place !== "main window", notify: (m) => void notices.push(m) } });
	if (place !== "main window") {
		const doc = new Window().document as unknown as Document;
		doc.body.appendChild(doc.adoptNode(h.root));
		if (place !== "pop-out window") {
			// The stand-in for pictures belongs to the first window
			Object.assign(doc.defaultView as object, { Image: window.Image, FileReader: window.FileReader });
			followWindow(h.ed);
		}
	}
	if (what === "cell") {
		h.ed.elements().push({ id: "tb", type: "table", x: 500, y: 300, colW: [100], rowH: [40], cells: [[{ text: "A" }]] });
		await h.ed.render();
		editCellAgain(h.ed, { id: "tb", r: 0, c: 0, run: { stepped: false } });
	} else startTextEdit(h.ed, h.ed.elements()[0] as never);
	await wait();
	const root = (h.ed.textEdit ?? h.ed.cellEdit)?.root as HTMLElement;
	(root.ownerDocument.createTreeWalker(root, 4).nextNode() as Text).data += "bc";
	root.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "bc" }));
	return h;
}
const notices: string[] = [];
const text = (h: Harness): string => (els(h.ed)[0] as unknown as { paras: { runs: { text: string }[] }[] }).paras.flatMap((p) => p.runs.map((r) => r.text)).join("");
const cellText = (h: Harness): unknown => (els(h.ed).find((e) => e.id === "tb")?.cells as { text: string }[][])[0]?.[0]?.text;

describe("T13 a picture dropped beside the text being edited", () => {
	it.each<[Source, Place]>([
		["file list", "pop-out window"],
		["file list", "pop-out window the editor has followed"],
		["Finder", "pop-out window"],
		["Finder", "pop-out window the editor has followed"],
	])("T13 from the %s, in the %s: it goes in where it was let go and what was typed is kept, each a step of its own", async (from, place) => {
		const h = await typing(place);
		const count = els(h.ed).length;
		expect(drop(h, from).defaultPrevented).toBe(true);
		await wait();
		expect(h.ed.editing).toBeNull();
		expect(text(h)).toBe("Abc");
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(last(h.ed)).toMatchObject({ type: "image", ...AT, w: 200, h: 100 });
		h.ed.undo();
		expect([els(h.ed).length, text(h)]).toEqual([count, "Abc"]);
		h.ed.undo();
		expect(text(h)).toBe("A");
	});

	it.each<Source>(["file list", "Finder"])("T13 from the %s beside a table cell being edited", async (from) => {
		const h = await typing("pop-out window", "cell");
		drop(h, from);
		await wait();
		expect([h.ed.editing, cellText(h), last(h.ed).type]).toEqual([null, "Abc", "image"]);
	});

	it.each<Source>(["file list", "Finder"])("T13 from the %s, in the main window: nothing goes in and the edit goes on, as before", async (from) => {
		const h = await typing("main window");
		const count = els(h.ed).length;
		expect(drop(h, from).defaultPrevented).toBe(true);
		await wait();
		expect([h.ed.editing, els(h.ed).length]).toEqual(["t1", count]);
	});

	it.each<Place>(["main window", "pop-out window"])("T13 a file that is no picture, in the %s: nothing goes in and the edit goes on", async (place) => {
		const h = await typing(place);
		const count = els(h.ed).length;
		expect(drop(h, "Finder", undefined, [file("x", "a.txt", "text/plain")]).defaultPrevented).toBe(true);
		await wait();
		expect([h.ed.editing, els(h.ed).length]).toEqual(["t1", count]);
	});

	it("T13 a picture that cannot be read: one message, and what was typed is kept", async () => {
		notices.length = 0;
		const h = await typing("pop-out window");
		const count = els(h.ed).length;
		drop(h, "Finder", undefined, [file("bad")]);
		await wait();
		expect([notices, text(h), els(h.ed).length]).toEqual([["這張圖片讀不出來，沒有插入"], "Abc", count]);
	});
});

describe("T13 on the very text being edited it is as before", () => {
	it.each<Place>(["main window", "pop-out window"])("T13 in the %s a picture of the file list goes in, a file of Finder does not", async (place) => {
		const h = await typing(place);
		const count = els(h.ed).length;
		const edited = h.ed.textEdit?.root ?? undefined;
		expect(edited).toBeDefined();
		drop(h, "Finder", edited);
		await wait();
		expect([h.ed.editing, els(h.ed).length]).toEqual(["t1", count]);
		drop(h, "file list", edited);
		await wait();
		expect([h.ed.editing, els(h.ed).length, text(h)]).toEqual([null, count + 1, "Abc"]);
	});
});
