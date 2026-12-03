// @vitest-environment happy-dom
/* Tests added after the stage 3 mutation run: keys the shell passes in (K02, K10), the
 * delete, duplicate and page-list actions (K10, K24), the size field and the colour palette
 * (K14, K01). */
import { describe, expect, it, vi } from "vitest";
import { buildPalette } from "../../src/editor/palette";
import { deleteSelected, duplicateSelected, copyPageAt } from "../../src/editor/actions";
import { cleanUpEditors, click, dbl, open, role, runs, tick } from "./format-helpers";

cleanUpEditors();

const kd = (k: string, init: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });

describe("keys from the shell", () => {
	it("K06 Escape with a selection clears it and is taken", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		const e = kd("Escape");
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K10 plain z and d, and other letters, are not shortcuts", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		ed.commitUndo();
		const before = ed.elements().length;
		for (const k of ["z", "d", "a"]) {
			const e = kd(k);
			expect(ed.handleKey(e)).toBe(false);
			expect(e.defaultPrevented).toBe(false);
		}
		expect(ed.elements().length).toBe(before);
		expect(ed.history.canUndo()).toBe(true);
		expect(ed.debugState().selection).toEqual(["t1"]);
	});

	it("K02 an arrow key moves the selection box with the element", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		expect(ed.handleKey(kd("ArrowRight", { shiftKey: true }))).toBe(true);
		const box = role(root, "selection-box") as HTMLElement;
		expect(box.style.left).toBe("110px");
		expect(ed.handleKey(kd("ArrowDown"))).toBe(true);
		expect(box.style.top).not.toBe("");
		expect(ed.handleKey(kd("PageDown"))).toBe(false);
	});

	it("K02 keys typed into fields, areas, menus and editable blocks belong to them; custom elements named like them do not count", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		const focus = (tag: string, extra: (n: HTMLElement) => void = () => undefined) => {
			const n = document.createElement(tag);
			n.tabIndex = 0;
			extra(n);
			document.body.appendChild(n);
			n.focus();
			return n;
		};
		for (const tag of ["input", "textarea", "select"]) {
			const n = focus(tag);
			expect(ed.handleKey(kd("ArrowRight")), tag).toBe(false);
			expect(ed.handleKey(kd("Delete")), tag).toBe(false);
			n.remove();
		}
		const edit = focus("div", (n) => {
			n.contentEditable = "true";
		});
		expect(ed.handleKey(kd("ArrowRight"))).toBe(false);
		edit.remove();
		for (const tag of ["my-input", "input-box", "x-select"]) {
			const n = focus(tag);
			expect(ed.handleKey(kd("ArrowRight")), tag).toBe(true);
			n.remove();
		}
	});
});

describe("delete, duplicate and the page list actions", () => {
	it("K10 deleting or duplicating with nothing selected leaves no undo step", async () => {
		const { ed } = await open();
		deleteSelected(ed);
		duplicateSelected(ed);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K24 copying a page that does not exist does nothing", async () => {
		const { ed } = await open();
		copyPageAt(ed, 99);
		expect(ed.deck.pages).toHaveLength(2);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K24 a copied page gets an id of the page kind", async () => {
		const { ed } = await open();
		copyPageAt(ed, 0);
		const id = ed.deck.pages[1]?.id ?? "";
		expect(id.startsWith("p")).toBe(true);
		expect(id).not.toBe("p1");
	});

	it("K24 a new page gets an id of the page kind", async () => {
		const { ed, root } = await open();
		click(role(root, "add-page"));
		await tick();
		const added = ed.deck.pages.find((p) => p.id === ed.debugState().page);
		expect(added?.id.startsWith("p")).toBe(true);
		expect(added?.id).not.toBe("p");
	});

	it("K24 the page buttons end text editing without a draw of their own", async () => {
		for (const act of ["add-page", "page-duplicate", "page-delete"]) {
			const { ed, root } = await open();
			await dbl(root, "t1");
			expect(ed.debugState().editing).toBe("t1");
			// the delete button of the other page, so the current page stays and only one draw is due
			const button = act === "page-delete" ? (Array.from(root.querySelectorAll('[data-role="page-delete"]'))[1] as HTMLElement) : role(root, act);
			const render = vi.spyOn(ed, "render");
			click(button);
			expect(ed.debugState().editing, act).toBeNull();
			expect(render, act).toHaveBeenCalledTimes(1);
			ed.destroy();
		}
	});
});

describe("the size field and the palette", () => {
	const field = (root: Element) => role(root, "font-size") as HTMLInputElement;
	const enter = (root: Element, v: string) => {
		const f = field(root);
		f.value = v;
		f.dispatchEvent(new Event("change", { bubbles: true }));
		return tick();
	};

	it("K14 a size that is not a positive number is refused and the field shows the real size again", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		for (const v of ["abc", "0", "-5", "Infinity", "", "   "]) {
			await enter(root, v);
			expect(field(root).value, v).toBe("18");
			expect(runs(ed, "t1")[0]?.[0]?.sizePt, v).toBe(18);
		}
		expect(ed.history.canUndo()).toBe(false);
		await enter(root, "30");
		expect(runs(ed, "t1")[0]?.[0]?.sizePt).toBe(30);
	});

	it("K14 a change in some other control is not a size, and a swatch without a colour is not a colour", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const props = role(root, "props") as HTMLElement;
		const other = document.createElement("input");
		other.dataset.role = "something-else";
		other.value = "40";
		props.appendChild(other);
		other.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(runs(ed, "t1")[0]?.[0]?.sizePt).toBe(18);
		click(role(root, "text-color"));
		const blank = document.createElement("button");
		blank.dataset.role = "palette-swatch";
		props.appendChild(blank);
		click(blank);
		await tick();
		expect(ed.history.canUndo()).toBe(false);
		expect(runs(ed, "t1")[0]?.[0]?.color).toBeUndefined();
	});

	it("K14 a click or change on something that is not an element does nothing", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const props = role(root, "props") as HTMLElement;
		const text = document.createTextNode("x");
		props.appendChild(text);
		text.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		text.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K14 picking a colour closes the palette", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		click(role(root, "text-color"));
		expect(role(root, "palette-swatch")).not.toBeNull();
		click(role(root, "palette-swatch"));
		await tick();
		expect(role(root, "palette-swatch")).toBeNull();
		expect(ed.history.canUndo()).toBe(true);
	});

	it("K14 Escape closes the palette and keeps the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		click(role(root, "text-color"));
		expect(role(root, "palette-swatch")).not.toBeNull();
		const e = kd("Escape");
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		expect(role(root, "palette-swatch")).toBeNull();
		expect(ed.debugState().selection).toEqual(["t1"]);
	});

	it("K14 every swatch shows its colour and names it", () => {
		const pal = buildPalette(document);
		const sw = Array.from(pal.querySelectorAll<HTMLElement>('[data-role="palette-swatch"]'));
		expect(sw.length).toBeGreaterThan(10);
		for (const n of sw) {
			expect(n.title).toBe(`#${n.dataset.color ?? ""}`);
			expect(n.style.background.toLowerCase()).toContain(String(n.dataset.color).toLowerCase());
		}
		expect(pal.querySelectorAll(".dje-pal-row").length).toBeGreaterThan(1);
		expect(pal.className).toContain("dje-palette");
	});
});
