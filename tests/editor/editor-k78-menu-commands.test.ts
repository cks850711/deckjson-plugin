// @vitest-environment happy-dom
/* K78: what the commands of the right button's menu do: the same as the keys and the panel's buttons, with the
 * same undo steps, and a message where the clipboard cannot be reached. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { ELLIPSE, cleanUp, clipEvent, deck, el, ids, open, wrap } from "./clipboard-helpers";
import { choose, boxOf, commands, fakeClipboard, menu, need, press, rightClick, settle, tick } from "./menu-helpers";
import { cellSel, cleanUp as cleanUpTables, hit, open as openTables, selectTable, sweep, table } from "./table-cell-helpers";
import { cellPoint } from "./table-cell-helpers";

cleanUp();
cleanUpTables();

const sel = (ed: EditorInstance): string[] => ed.debugState().selection;
const ORDER = ["t1", "s1", "s2", "l1", "tb1", "gm1", "gm2"];

describe("K78 delete and the order", () => {
	it("K78 delete takes away what is selected, one undo step brings it back selected", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "l1"]);
		rightClick(boxOf(root, "s1"));
		choose(root, "delete");
		await tick();
		expect(ids(ed)).toEqual(["t1", "s2", "tb1", "gm1", "gm2"]);
		expect(menu(root)).toBeNull();
		ed.undo();
		await tick();
		expect(ids(ed)).toEqual(ORDER);
		expect(sel(ed)).toEqual(["s1", "l1"]);
	});

	it("K78 front and back move all that is selected, keep their order among themselves and take one undo step each", async () => {
		const { ed, root } = await open();
		ed.setSelection(["l1", "s1"]);
		rightClick(boxOf(root, "s1"));
		choose(root, "front");
		await tick();
		expect(ids(ed)).toEqual(["t1", "s2", "tb1", "gm1", "gm2", "s1", "l1"]);
		rightClick(boxOf(root, "gm1"));
		choose(root, "back");
		await tick();
		expect(ids(ed)).toEqual(["gm1", "gm2", "t1", "s2", "tb1", "s1", "l1"]);
		ed.undo();
		await tick();
		ed.undo();
		await tick();
		expect(ids(ed)).toEqual(ORDER);
	});

	it("K78 front is grey for what is on top already, back for what is at the bottom, both for the only element", async () => {
		fakeClipboard();
		const { ed, root } = await open();
		rightClick(boxOf(root, "gm1"));
		expect(commands(root).slice(3)).toEqual(["-front", "back"]);
		rightClick(boxOf(root, "t1"));
		expect(commands(root).slice(3)).toEqual(["front", "-back"]);
		ed.elements().splice(1);
		rightClick(boxOf(root, "t1"));
		expect(commands(root).slice(3)).toEqual(["-front", "-back"]);
	});

	it("K78 the panel's front button at the front leaves no undo step", async () => {
		const { ed, root } = await open();
		ed.elements().splice(5); // no group: the panel shows the order of one element
		ed.setSelection(["tb1"]);
		need(root, "order-front").click();
		await tick();
		expect(ed.history.canUndo()).toBe(false);
		need(root, "order-back").click();
		await tick();
		expect(ids(ed)[0]).toBe("tb1");
	});
});

describe("K78 copy and paste", () => {
	it("K78 copy writes what Mod+C writes, and paste puts it in as Mod+V does", async () => {
		const clip = fakeClipboard();
		const { ed, root, notices } = await open();
		rightClick(boxOf(root, "s1"));
		const byKey = clipEvent("copy");
		root.dispatchEvent(byKey);
		choose(root, "copy");
		await settle();
		expect(clip.data).toEqual({ "text/plain": byKey.clipboardData.getData("text/plain") });
		rightClick(need(root, "slide"), [900, 600]);
		choose(root, "paste");
		await settle();
		expect(ids(ed)).toHaveLength(ORDER.length + 1);
		expect(sel(ed)).toEqual([ids(ed).at(-1)]);
		expect(el(ed, sel(ed)[0] ?? "")).toMatchObject({ x: 576, y: 106, w: 200, h: 120, fill: "E63946" });
		ed.undo();
		await tick();
		expect(ids(ed)).toEqual(ORDER);
		expect(notices).toEqual([]);
	});

	it("K78 a clipboard that refuses, and one with nothing for a slide, say so", async () => {
		const clip = fakeClipboard({ "text/plain": "just words" });
		const { ed, root, notices } = await open();
		rightClick(need(root, "slide"));
		choose(root, "paste");
		await settle();
		expect(notices).toEqual(["剪貼簿裡沒有可以貼到投影片的東西"]);
		clip.data = {};
		rightClick(need(root, "slide"));
		choose(root, "paste");
		await settle();
		expect(notices).toHaveLength(2);
		clip.refuse = true;
		rightClick(need(root, "slide"));
		choose(root, "paste");
		await settle();
		expect(notices[2]).toBe("這裡讀不到剪貼簿，請改按 Ctrl+V 貼上");
		rightClick(boxOf(root, "s1"));
		choose(root, "copy");
		await settle();
		expect(notices[3]).toBe("這裡寫不進剪貼簿，請改按 Ctrl+C 複製");
		expect(ids(ed)).toEqual(ORDER);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K78 without a clipboard the two commands are grey", async () => {
		fakeClipboard(null);
		const { root } = await open();
		rightClick(boxOf(root, "s1"));
		expect(commands(root).slice(0, 2)).toEqual(["-copy", "-paste"]);
		rightClick(need(root, "slide"));
		expect(commands(root)).toEqual(["-paste"]);
	});

	it("K78 nothing is pasted when the page was changed, or the tab closed, while the browser asked for permission", async () => {
		fakeClipboard({ "text/plain": wrap([ELLIPSE]) });
		const { ed, root, notices } = await open();
		rightClick(need(root, "slide"));
		choose(root, "paste");
		ed.openPage("p3");
		await settle();
		expect(ed.elements()).toHaveLength(0);
		rightClick(need(root, "slide"));
		choose(root, "paste");
		ed.destroy();
		await settle();
		expect(notices).toEqual([]);
	});
});

describe("K78 cells of a table", () => {
	const texts = (ed: EditorInstance) => table(ed, "ta").cells.map((row) => row.map((c) => String(c.text)));

	it("K78 with cells selected copy takes those cells, and paste goes into the cell that was right-clicked", async () => {
		const clip = fakeClipboard();
		const { ed, root } = await openTables();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		rightClick(boxOf(root, "ta"), cellPoint(ed, "ta", 1, 0));
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 0, r1: 1, c1: 1 });
		choose(root, "copy");
		await settle();
		expect((JSON.parse(clip.data["text/plain"] ?? "") as { elements: unknown[] }).elements[0]).toMatchObject({ type: "table", colW: [100, 100] });
		rightClick(boxOf(root, "ta"), cellPoint(ed, "ta", 2, 2));
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 2, c1: 2 });
		choose(root, "paste");
		await settle();
		expect(texts(ed).slice(2)).toEqual([["20", "21", "00", "01"], ["30", "31", "10", "11"]]);
		expect(ed.elements()).toHaveLength(3);
	});

	it("K78 with cells selected the delete command says that it takes the whole table, as the Delete key does", async () => {
		const { ed, root } = await openTables();
		await selectTable(root, ed, "ta");
		rightClick(boxOf(root, "ta"), cellPoint(ed, "ta", 1, 1));
		expect(cellSel(ed)).toBeNull();
		expect(need(root, "menu-delete").textContent).toMatch(/^刪除(?!表格)/);
		press(ed, "Escape");
		await hit(root, ed, "ta", 1, 1);
		rightClick(boxOf(root, "ta"), cellPoint(ed, "ta", 1, 1));
		expect(need(root, "menu-delete").textContent).toMatch(/^刪除整張表格/);
		choose(root, "delete");
		await tick();
		expect(ed.elements().map((x) => x.id)).toEqual(["tm", "t1"]);
	});
});

describe("K78 the words", () => {
	const made: EditorInstance[] = [];
	afterEach(() => {
		for (const ed of made.splice(0)) ed.destroy();
	});

	it("K78 English, with the keys of this computer beside the commands", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const ed = await mount(root, { deck: structuredClone(deck), lang: "en", idPrefix: "e", zoom: 1 });
		made.push(ed);
		rightClick(boxOf(root, "s1"));
		const shown = Array.from(root.querySelectorAll('[role="menuitem"]')).map((n) => Array.from(n.children).map((c) => c.textContent));
		expect(shown).toEqual([["Copy", "Ctrl+C"], ["Paste", "Ctrl+V"], ["Delete", "Del"], ["Bring to front"], ["Send to back"]]);
		expect(menu(root)?.getAttribute("aria-label")).toBe("Commands for the selection");
	});
});
