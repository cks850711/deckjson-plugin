// @vitest-environment happy-dom
/* K94: while the slide sorter is open nothing changes the page it covers. Every way to change a page is tried twice:
 * on the slide, where it must change the deck (or the trial shows nothing), and then in the sorter, where the deck,
 * the undo history and the page that is open afterwards stay as they were. */
import { describe, expect, it } from "vitest";
import { add } from "../../src/editor/actions";
import { clipboardText } from "../../src/editor/clipboard";
import { armPainter } from "../../src/editor/painter";
import { insertImageFile } from "../../src/editor/images";
import { setUnsaved, type EditorServices } from "../../src/editor/index";
import { dropEvent, file, pasteEvent, useFakeImage } from "./image-helpers";
import { page as htmlPage, table, td, useFakeLayout } from "./paste-table-helpers";
import { click, json, key, open, pointer, press, role, wait, type Opened } from "./sorter-helpers";

useFakeImage();
useFakeLayout();

const PNG = "data:image/png;base64,AAAA";
const services: EditorServices = {
	pickFile: () => Promise.resolve(file("400x200")),
	draggedImage: (e) => (e.dataTransfer?.types.includes("host") ? { read: () => Promise.resolve(file("400x200")) } : null),
	save: () => undefined,
};

const slide = (o: Opened) => role(o.root, "slide");
const boxOf = (o: Opened, id: string) => slide(o).querySelector(`[data-id="${id}"]`) as HTMLElement;
const send = (n: Element, e: Event) => void n.dispatchEvent(e);
const hostDrag = (type: string) => Object.assign(dropEvent(type, [], { x: 100, y: 100 }), { dataTransfer: { files: [], types: ["host"], getData: () => "", dropEffect: "copy" } });
/** What was copied before the sorter was opened. */
let copied = "";
const paste = (data: Record<string, string>) => {
	const e = pasteEvent([]);
	Object.assign((e as ClipboardEvent).clipboardData as object, { getData: (t: string) => data[t] ?? "", types: Object.keys(data) });
	return e;
};
const cut = () => Object.assign(new Event("cut", { bubbles: true, cancelable: true }), { clipboardData: { setData: () => undefined, getData: () => "", items: [], files: [], types: [] } });
/** Clicks a button, if it is there and not in a panel that is closed. */
const button = (r: string, more = "") => (o: Opened) => {
	const b = o.root.querySelector(`[data-role="${r}"]${more}`);
	if (b && !b.closest("[hidden]")) click(b);
};
const layoutTab = button("prop-tab", '[data-tab="layout"]');
function dragOnSlide(o: Opened): void {
	send(boxOf(o, "s1"), pointer("pointerdown", 600, 120));
	for (const x of [620, 660, 700]) send(slide(o), pointer("pointermove", x, 160));
	send(slide(o), pointer("pointerup", 700, 160));
}
function change(o: Opened, selector: string, value: string): void {
	const f = o.root.querySelector<HTMLInputElement>(selector);
	if (!f) return;
	f.value = value;
	for (const type of ["input", "change"]) send(f, new Event(type, { bubbles: true }));
}

interface Trial { name: string; before?: (o: Opened) => void; run: (o: Opened) => void }
const TRIALS: Trial[] = [
	{ name: "paste an element", run: (o) => send(o.ed.viewDoc.activeElement ?? o.root, paste({ "text/plain": copied })) },
	{ name: "paste a table from a web page", run: (o) => send(o.root, paste({ "text/html": htmlPage(table([[td("x"), td("y")]])) })) },
	{ name: "paste a picture", run: (o) => send(o.root, pasteEvent([file("400x200")])) },
	{ name: "cut", run: (o) => send(o.root, cut()) },
	{ name: "Delete", run: (o) => void key(o.ed, "Delete") },
	{ name: "Backspace", run: (o) => void key(o.ed, "Backspace") },
	{ name: "Mod+D", run: (o) => void key(o.ed, "d", { metaKey: true }) },
	{ name: "Mod+B", before: (o) => o.ed.setSelection(["t1"]), run: (o) => void key(o.ed, "b", { metaKey: true }) },
	{ name: "Mod+I", before: (o) => o.ed.setSelection(["t1"]), run: (o) => void key(o.ed, "i", { metaKey: true }) },
	...["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].flatMap((k): Trial[] => [
		{ name: k, run: (o) => void key(o.ed, k) },
		{ name: `Shift+${k}`, run: (o) => void key(o.ed, k, { shiftKey: true }) },
	]),
	{ name: "drop a file on the slide", run: (o) => send(slide(o), dropEvent("drop", [file("400x200")], { x: 100, y: 100 })) },
	{ name: "drop a picture of the program's file list", run: (o) => send(slide(o), hostDrag("drop")) },
	...["add-text", "add-table", "add-image", "add-chart"].map((r): Trial => ({ name: `toolbar ${r}`, run: button(r) })),
	{ name: "toolbar add-shape", run: (o) => (button("add-shape")(o), button("shape-option", '[data-shape="rect"]')(o)) },
	{ name: "a shape of the gallery that was open", before: button("add-shape"), run: button("shape-option", '[data-shape="rect"]') },
	{ name: "a field of the property panel", before: layoutTab, run: (o) => change(o, '[data-role="rotation"]', "33") },
	{ name: "a button of the property panel", before: layoutTab, run: button("rotate-90") },
	{ name: "the speaker notes", before: (o) => o.ed.setSelection([]), run: (o) => change(o, '[data-role="page-notes"]', "note") },
	{ name: "the menu of the right button", run: (o) => (send(boxOf(o, "s1"), new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 600, clientY: 100 })), button("menu-delete")(o)) },
	{ name: "a menu that was open", before: (o) => send(boxOf(o, "s1"), new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 600, clientY: 100 })), run: button("menu-delete") },
	{ name: "the format painter", before: (o) => armPainter(o.ed), run: (o) => send(boxOf(o, "t1"), pointer("pointerdown", 150, 100)) },
	{ name: "dragging an element", run: dragOnSlide },
	{ name: "the layers", before: button("layers-toggle"), run: button("layer-eye") },
	{ name: "the master button", before: (o) => void (o.ed.deck.master = null as never), run: button("master-item") },
	...["page-duplicate", "page-delete", "add-page"].map((r): Trial => ({ name: r, run: button(r) })),
];

async function prepared(t: Trial): Promise<Opened> {
	const o = await open({ services });
	o.ed.setSelection(["s1"]);
	copied = clipboardText(o.ed) ?? "";
	t.before?.(o);
	await o.ed.drawsDone();
	return o;
}
const settle = async (o: Opened) => {
	await wait(30);
	await o.ed.drawsDone();
};

describe("K94 the covered page is safe", () => {
	it.each(TRIALS)("K94 $name", async (t) => {
		const free = await prepared(t);
		const was = json(free.ed);
		t.run(free);
		await settle(free);
		expect(json(free.ed), "on the slide it changes the deck").not.toBe(was);

		const o = await prepared(t);
		const before = json(o.ed);
		click(o.button);
		expect(o.ed.selIds).toEqual([]);
		t.run(o);
		await settle(o);
		expect(json(o.ed)).toBe(before);
		expect(o.ed.history.canUndo()).toBe(false);
		expect(o.root.querySelector(".dje-sorting")).not.toBeNull();
		click(o.button);
		await settle(o);
		expect(json(o.ed)).toBe(before);
	});

	it("K94 a file dropped on the pages is taken and refused; a tab of the program is left to it", async () => {
		const o = await open({ services });
		click(o.button);
		for (const e of [dropEvent("dragover", [file("400x200")], { x: 1, y: 1 }), hostDrag("dragover")] as DragEvent[]) {
			send(o.list, e);
			expect(e.defaultPrevented).toBe(true);
			expect(e.dataTransfer?.dropEffect).toBe("none");
		}
		const other = dropEvent("dragover", [], { x: 1, y: 1 });
		send(o.list, other);
		expect(other.defaultPrevented).toBe(false);
	});

	it("K94 undo, redo, saving and what an export reads work as always", async () => {
		let saved = 0;
		const o = await open({ services: { save: () => void saved++ } });
		o.ed.setSelection(["s1"]);
		const start = json(o.ed);
		key(o.ed, "ArrowRight");
		const moved = json(o.ed);
		click(o.button);
		expect(o.ed.currentDeck()).toEqual(JSON.parse(moved));
		setUnsaved(o.ed, true);
		click(role(o.root, "tb-save"));
		expect(saved).toBe(1);
		expect(key(o.ed, "z", { metaKey: true })).toBe(true);
		expect(json(o.ed)).toBe(start);
		expect(o.ed.selIds).toEqual([]);
		await o.ed.drawsDone();
		expect(o.ed.selIds).toEqual([]);
		expect(key(o.ed, "Delete")).toBe(false);
		expect(json(o.ed)).toBe(start);
		key(o.ed, "z", { metaKey: true, shiftKey: true });
		expect(json(o.ed)).toBe(moved);
		click(role(o.root, "tb-undo"));
		expect(json(o.ed)).toBe(start);
		click(role(o.root, "tb-redo"));
		expect(json(o.ed)).toBe(moved);
		expect(o.root.querySelector(".dje-sorting")).not.toBeNull();
	});

	it("K94 the format painter is put down, a menu with nothing selected closes, and a late selection does not come", async () => {
		const o = await open();
		o.ed.setSelection(["s1"]);
		armPainter(o.ed);
		click(o.button);
		expect(o.ed.propsState.painter).toBeNull();
		click(o.button);
		send(slide(o), new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 900, clientY: 600 }));
		expect(role(o.root, "menu-paste")).not.toBeNull();
		click(o.button);
		expect(role(o.root, "menu-paste")).toBeNull();
		o.ed.setSelection(["s1"]);
		expect(o.ed.selIds).toEqual([]);
	});

	it("K94 cells that undo would select again stay unselected too", async () => {
		const o = await open();
		o.ed.setSelection(["tb1"]);
		o.ed.cellSel = { id: "tb1", r0: 0, c0: 0, r1: 0, c1: 1 };
		o.ed.commitUndo();
		(o.ed.elements()[0] as unknown as { x: number }).x = 5;
		click(o.button);
		key(o.ed, "z", { metaKey: true });
		expect([o.ed.cellSel, o.ed.selIds]).toEqual([null, []]);
		await o.ed.drawsDone();
		expect([o.ed.cellSel, o.ed.selIds]).toEqual([null, []]);
	});

	it("K94 a picture that was still being read when the sorter opened is not hidden: the slide comes back with it", async () => {
		const o = await open();
		const reading = insertImageFile(o.ed, file("400x200"));
		click(o.button);
		expect(await reading).toBe(true);
		expect(o.root.querySelector(".dje-sorting")).toBeNull();
		expect(o.ed.page().elements.at(-1)?.type).toBe("image");
		expect(o.ed.selIds).toHaveLength(1);
	});

	it("K94 adding with the sorter closed is as before", async () => {
		const o = await open();
		press(o.item("p2"));
		add(o.ed, { id: "n1", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: PNG });
		expect(o.ed.selIds).toEqual(["n1"]);
	});
});
