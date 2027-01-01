// @vitest-environment happy-dom
/* G03: a section started or renamed in the slide sorter, its name typed in its bar. */
import { describe, expect, it } from "vitest";
import { enterTyped, typedWaiting } from "../../src/editor/index";
import { endPresent, present } from "../../src/editor/present";
import { menu, need, rightClick } from "./menu-helpers";
import { click, deck, items, json, key, open, pointer, press, role, type Opened } from "./sorter-helpers";

const on = (o: Opened) => o.root.querySelector(".dje-sorting") !== null;
const sections = (o: Opened) => o.ed.deck.pages.map((p) => `${p.section ? `[${p.section}]` : ""}${p.id.slice(1)}`).join("");
const bars = (o: Opened) => Array.from(o.root.querySelectorAll<HTMLElement>('[data-role="section-bar"]'));
const field = (o: Opened) => o.root.querySelector<HTMLInputElement>('[data-role="sorter-section-name"]');
const input = (o: Opened) => {
	const f = field(o);
	if (!f) throw new Error("no field");
	return f;
};
function type(o: Opened, value: string): void {
	const f = input(o);
	f.value = value;
	f.dispatchEvent(new InputEvent("input", { bubbles: true }));
}
/** A key as the browser sends it to the field, after the shell has had it. */
function keyIn(o: Opened, k: string, more: KeyboardEventInit = {}): KeyboardEvent {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more });
	const f = input(o);
	o.ed.handleKey(e);
	f.dispatchEvent(e);
	return e;
}
async function sorter(more: (d: ReturnType<typeof deck>) => void = () => undefined): Promise<Opened> {
	const d = deck();
	more(d);
	const o = await open({ deck: d });
	click(o.button);
	await o.ed.drawsDone();
	return o;
}
const choose = (o: Opened, target: Element, name: string) => {
	rightClick(target);
	click(need(o.root, `menu-${name}`));
};
const start = (o: Opened, id: string) => choose(o, o.item(id), "section-start");
const rename = (o: Opened) => choose(o, bars(o)[0] as HTMLElement, "section-rename");
const undo = (o: Opened) => key(o.ed, "z", { metaKey: true });

describe("G03 starting a section in the slide sorter", () => {
	it("G03 the section has the name the panel gives, selected in its bar; with the typed one it is one undo step", async () => {
		const o = await sorter();
		const was = json(o.ed);
		start(o, "p6");
		expect(sections(o)).toBe("123[B]45[章節 6]67");
		expect([document.activeElement === input(o), input(o).value, input(o).selectionStart, input(o).selectionEnd]).toEqual([true, "章節 6", 0, 4]);
		expect(input(o).closest('[data-role="section-bar"]')?.nextElementSibling).toBe(o.item("p6"));
		type(o, "Results");
		const e = keyIn(o, "Enter");
		expect([e.defaultPrevented, field(o), sections(o), on(o)]).toEqual([true, null, "123[B]45[Results]67", true]);
		expect(bars(o).map((b) => b.textContent)).toEqual(["▸ B", "▸ Results"]);
		expect(document.activeElement).toBe(o.list);
		await o.ed.drawsDone();
		undo(o);
		expect([json(o.ed), o.ed.history.canUndo()]).toEqual([was, false]);
		key(o.ed, "z", { metaKey: true, shiftKey: true });
		expect(sections(o)).toBe("123[B]45[Results]67");
	});

	it("G03 Escape gives up the name, not the section, and stays in the sorter", async () => {
		const o = await sorter((d) => Object.assign(d.pages[1] as object, { name: "Intro" }));
		start(o, "p2");
		type(o, "xyz");
		keyIn(o, "Escape");
		expect([field(o), sections(o), on(o)]).toEqual([null, "1[Intro]23[B]4567", true]);
		undo(o);
		expect([sections(o), o.ed.history.canUndo()]).toEqual(["123[B]4567", false]);
	});

	it("G03 a name that is taken gets a number, and the first name leaves no trace on other sections", async () => {
		const o = await sorter((d) => Object.assign(d.pages[6] as object, { section: "章節 2" }));
		start(o, "p2");
		expect(sections(o)).toBe("1[章節 2]23[B]456[章節 2 (2)]7");
		type(o, "B");
		keyIn(o, "Enter");
		expect(sections(o)).toBe("1[B]23[B (2)]456[章節 2]7");
	});

	it("G03 undo with nothing typed takes the section back; after typing it is the field's own", async () => {
		const o = await sorter();
		const was = json(o.ed);
		start(o, "p6");
		type(o, "ab");
		expect(keyIn(o, "z", { metaKey: true }).defaultPrevented).toBe(false);
		expect(field(o)).not.toBeNull();
		type(o, "章節 6");
		expect(key(o.ed, "z", { metaKey: true })).toBe(true);
		expect([json(o.ed), field(o)]).toEqual([was, null]);
	});

	it("G03 the Enter that chose the command, still held, does not end the typing", async () => {
		const o = await sorter();
		rightClick(o.item("p6"));
		key(o.ed, "ArrowUp");
		key(o.ed, "Enter");
		keyIn(o, "Enter", { repeat: true });
		expect(field(o)).not.toBeNull();
	});
});

describe("G03 renaming a section in its bar", () => {
	it("G03 is one undo step; the same name is none", async () => {
		const o = await sorter();
		rename(o);
		expect([input(o).value, sections(o)]).toEqual(["B", "123[B]4567"]);
		keyIn(o, "Enter");
		expect(o.ed.history.canUndo()).toBe(false);
		rename(o);
		type(o, " B ");
		keyIn(o, "Enter");
		expect(o.ed.history.canUndo()).toBe(false);
		rename(o);
		type(o, "Method");
		keyIn(o, "Enter");
		expect(sections(o)).toBe("123[Method]4567");
		undo(o);
		expect([sections(o), o.ed.history.canUndo()]).toEqual(["123[B]4567", false]);
	});

	it("G03 an empty name falls back as in the panel: to the page's name, or a general one", async () => {
		const o = await sorter();
		rename(o);
		type(o, "");
		keyIn(o, "Enter");
		expect(sections(o)).toBe("123[章節]4567");
	});

	it("G03 no key of the sorter acts while typing, and an input method's Enter and Escape are its own", async () => {
		const o = await sorter();
		rename(o);
		for (const k of ["ArrowRight", "ArrowDown", "Delete", "Backspace", " ", "a"]) expect(keyIn(o, k).defaultPrevented, k).toBe(false);
		expect(keyIn(o, "a", { metaKey: true }).defaultPrevented).toBe(false);
		expect([o.ed.pageId, o.ed.pagesState.sorter.picked.size]).toEqual(["p1", 0]);
		input(o).dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		type(o, "ㄓㄤ");
		for (const k of ["Enter", "Escape"]) expect(keyIn(o, k, { isComposing: true }).defaultPrevented).toBe(false);
		expect([input(o).value, on(o), sections(o)]).toEqual(["ㄓㄤ", true, "123[B]4567"]);
		type(o, "章");
		input(o).dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
		keyIn(o, "Enter"); // some engines send it only now: it has confirmed the character
		expect(input(o).value).toBe("章");
		keyIn(o, "Enter");
		expect([field(o), sections(o)]).toEqual([null, "123[章]4567"]);
	});

	it("G03 a press in the field neither drags nor picks the section, and paste is the field's", async () => {
		const o = await sorter();
		rename(o);
		press(input(o));
		expect([o.ed.pagesState.drag, o.ed.pagesState.sorter.picked.size]).toEqual([null, 0]);
		const paste = new Event("paste", { bubbles: true, cancelable: true });
		Object.assign(paste, { clipboardData: { getData: () => "x", files: [], items: [], types: ["text/plain"] } });
		input(o).dispatchEvent(paste);
		expect(paste.defaultPrevented).toBe(false);
		const own = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
		input(o).dispatchEvent(own);
		expect([own.defaultPrevented, menu(o.root), field(o) !== null]).toEqual([false, null, true]);
	});
});

describe("G03 a name half typed is kept", () => {
	const LEAVES: [string, (o: Opened) => void][] = [
		["a press on another page", (o) => (o.item("p2").dispatchEvent(pointer("pointerdown", 0, 0)), o.list.focus(), click(o.item("p2")))],
		["the button back to the slide", (o) => click(o.button)],
		["the menu of another page", (o) => void rightClick(o.item("p2"))],
		["a slide show", (o) => (present(o.ed), void endPresent(o.ed))],
		["the focus going elsewhere", (o) => input(o).blur()],
	];
	it.each(LEAVES)("G03 %s takes it, on the page it was typed for", async (_name, leave) => {
		const o = await sorter();
		rename(o);
		type(o, "Half");
		leave(o);
		await o.ed.drawsDone();
		expect([field(o), sections(o)]).toEqual([null, "123[Half]4567"]);
		undo(o);
		expect(sections(o)).toBe("123[B]4567");
	});

	it("G03 saving, as closing the tab does, writes it and leaves the field; what follows is the same undo step", async () => {
		for (const begin of [rename, (o: Opened) => start(o, "p4")]) {
			const o = await sorter((d) => {
				if (begin !== rename) delete (d.pages[3] as { section?: string }).section;
				Object.assign(d.pages[6] as object, { section: "C" });
			});
			const was = json(o.ed);
			begin(o);
			type(o, "C");
			expect(typedWaiting(o.ed)).toBe(true);
			enterTyped(o.ed);
			expect(sections(o)).toBe("123[C]456[C (2)]7");
			await o.ed.drawsDone();
			expect([document.activeElement === input(o), input(o).value]).toEqual([true, "C"]);
			type(o, "Cat");
			keyIn(o, "Enter");
			expect(sections(o)).toBe("123[Cat]456[C]7");
			await o.ed.drawsDone();
			undo(o);
			expect([json(o.ed), o.ed.history.canUndo()]).toEqual([was, false]);
		}
	});

	it("G03 Escape after a save puts the old name back", async () => {
		const o = await sorter();
		rename(o);
		type(o, "Ha");
		enterTyped(o.ed);
		type(o, "Half");
		keyIn(o, "Escape");
		expect([sections(o), o.ed.history.canUndo()]).toEqual(["123[B]4567", false]);
	});

	it("G03 the undo button takes back what was typed", async () => {
		const o = await sorter();
		choose(o, o.item("p2"), "skip"); // or the button is gray
		rename(o);
		type(o, "Half");
		click(role(o.root, "tb-undo"));
		expect([field(o), sections(o)]).toEqual([null, "123[B]4567"]);
		click(role(o.root, "tb-redo"));
		expect(sections(o)).toBe("123[Half]4567");
	});

	it("G03 the page pressed to leave the field is the same node all along, or the browser would send it no click", async () => {
		const o = await sorter();
		start(o, "p6");
		type(o, "New");
		const moved: Node[] = [];
		const watch = new MutationObserver((all) => void moved.push(...all.flatMap((m) => Array.from(m.addedNodes))));
		watch.observe(o.list, { childList: true });
		input(o).blur();
		await o.ed.drawsDone();
		watch.disconnect();
		expect(sections(o)).toBe("123[B]45[New]67");
		expect(moved).toEqual([bars(o)[1]]);
	});

	it("G03 rows that change meanwhile leave the field as it is; without its page it goes, and nothing is written", async () => {
		const o = await sorter();
		rename(o);
		type(o, "Half");
		const f = input(o);
		o.ed.deck.pages.splice(1, 1);
		await o.ed.render();
		expect([field(o) === f, document.activeElement === f, f.value]).toEqual([true, true, "Half"]);
		expect(items(o.root).map((n) => n.dataset.pageId)).toEqual(["p1", "p3", "p4", "p5", "p6", "p7"]);
		o.ed.deck.pages.splice(2, 1);
		await o.ed.render();
		expect([field(o), sections(o)]).toEqual([null, "13567"]);
		expect(document.activeElement).toBe(o.list);
	});

	it("G03 Obsidian closing the editor with the field open throws nothing", async () => {
		const o = await sorter();
		rename(o);
		type(o, "Half");
		expect(() => o.ed.destroy()).not.toThrow();
	});
});
