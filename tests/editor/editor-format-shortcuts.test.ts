// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { boxOf, cleanUpEditors, dbl, key, open, press, role, runs, select, tick } from "./format-helpers";
import { MOD, flag, on } from "./format-carry-helpers";

cleanUpEditors();

/* K42: Mod+B and Mod+I. A selected box that is not being edited changes as a whole, like the panel
 * button (DJA has no such shortcut, so there is no reference). While editing, a selection changes only
 * the selected text. The panel buttons on a selected box are compared with DJA (compare K42). */

describe("Mod+B and Mod+I on a selected box that is not being edited", () => {
	for (const mod of MOD) {
		const name = "metaKey" in mod ? "Cmd" : "Ctrl";
		it(`K42 ${name}+B bolds the whole box and ${name}+B again takes it off, as one undo step each`, async () => {
			const { ed } = await open();
			ed.setSelection(["t1"]);
			const e = new KeyboardEvent("keydown", { key: "b", code: "KeyB", cancelable: true, ...mod });
			expect(ed.handleKey(e)).toBe(true);
			expect(e.defaultPrevented).toBe(true);
			await tick();
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", true]]);
			expect(ed.debugState().editing).toBeNull();
			expect(ed.debugState().selection).toEqual(["t1"]);
			expect(ed.handleKey(new KeyboardEvent("keydown", { key: "b", code: "KeyB", cancelable: true, ...mod }))).toBe(true);
			await tick();
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", false]]);
			ed.undo();
			await tick();
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", true]]);
			ed.undo();
			await tick();
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", undefined]]);
		});

		it(`K42 ${name}+I italicizes the whole box and the text is not changed`, async () => {
			const { ed } = await open();
			ed.setSelection(["t1"]);
			expect(ed.handleKey(new KeyboardEvent("keydown", { key: "i", code: "KeyI", cancelable: true, ...mod }))).toBe(true);
			await tick();
			expect(flag(ed, "t1", "italic")).toEqual([["Hello world", true]]);
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", undefined]]);
		});
	}

	it("K42 on runs of mixed weight the shortcut makes all of them bold, then all of them not bold, like the panel button", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t2"]);
		ed.handleKey(new KeyboardEvent("keydown", { key: "b", code: "KeyB", metaKey: true, cancelable: true }));
		await tick();
		expect(runs(ed, "t2").flat().map((r) => r.bold)).toEqual([true, true, true, true]);
		expect(on(root, "text-bold")).toBe(true);
		ed.handleKey(new KeyboardEvent("keydown", { key: "b", code: "KeyB", metaKey: true, cancelable: true }));
		await tick();
		expect(runs(ed, "t2").flat().map((r) => r.bold)).toEqual([false, false, false, false]);
	});

	it("K42 it works on a shape that has text, and the panel button follows", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s2"]);
		ed.handleKey(new KeyboardEvent("keydown", { key: "i", code: "KeyI", ctrlKey: true, cancelable: true }));
		await tick();
		expect(flag(ed, "s2", "italic")).toEqual([["abcdef", true]]);
		expect(on(root, "text-italic")).toBe(true);
	});

	it("K42 it is the same change as the panel button", async () => {
		const a = await open();
		a.ed.setSelection(["t2"]);
		await press("text-bold", a.root);
		const b = await open();
		b.ed.setSelection(["t2"]);
		b.ed.handleKey(new KeyboardEvent("keydown", { key: "b", code: "KeyB", metaKey: true, cancelable: true }));
		await tick();
		expect(runs(b.ed, "t2")).toEqual(runs(a.ed, "t2"));
	});

	it("K42 the key is left alone when there is nothing to format, or another key is held, or a field has the focus", async () => {
		const { ed, root } = await open();
		const k = (init: KeyboardEventInit) => new KeyboardEvent("keydown", { key: "b", code: "KeyB", cancelable: true, ...init });
		/* nothing selected */
		let e = k({ metaKey: true });
		expect(ed.handleKey(e)).toBe(false);
		expect(e.defaultPrevented).toBe(false);
		/* a shape without text, a line, two boxes */
		for (const ids of [["s1"], ["l1"], ["t1", "t2"]]) {
			ed.setSelection(ids);
			e = k({ metaKey: true });
			expect(ed.handleKey(e)).toBe(false);
			expect(e.defaultPrevented).toBe(false);
		}
		ed.setSelection(["t1"]);
		for (const init of [{ metaKey: true, shiftKey: true }, { metaKey: true, altKey: true }, {}] as KeyboardEventInit[]) {
			e = k(init);
			expect(ed.handleKey(e)).toBe(false);
		}
		/* a field of the panel has the focus */
		const field = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
		field.focus();
		e = k({ metaKey: true });
		expect(ed.handleKey(e)).toBe(false);
		expect(e.defaultPrevented).toBe(false);
		field.blur();
		expect(flag(ed, "t1", "bold")).toEqual([["Hello world", undefined]]);
		expect(ed.history.canUndo()).toBe(false);
		expect(boxOf(root, "t1")).toBeTruthy();
	});
});

describe("Mod+B and Mod+I while editing with text selected", () => {
	for (const mod of MOD) {
		it(`K42 ${"metaKey" in mod ? "Cmd" : "Ctrl"}+B over all of the text bolds all of it and editing goes on`, async () => {
			const { ed, root } = await open();
			const r = await dbl(root, "t1");
			select(ed, r, 0, 0, 0, 11);
			expect(key(r, "b", { code: "KeyB", ...mod }).defaultPrevented).toBe(true);
			await tick();
			expect(flag(ed, "t1", "bold")).toEqual([["Hello world", true]]);
			expect(ed.debugState().editing).toBe("t1");
			expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 11 });
		});
	}

	it("K42 Cmd+I over two paragraphs italicizes both, and is the same as the panel button", async () => {
		const a = await open();
		let r = await dbl(a.root, "t2");
		select(a.ed, r, 0, 0, 1, 16);
		key(r, "i", { code: "KeyI", metaKey: true });
		await tick();
		const b = await open();
		r = await dbl(b.root, "t2");
		select(b.ed, r, 0, 0, 1, 16);
		await press("text-italic", b.root);
		expect(runs(a.ed, "t2")).toEqual(runs(b.ed, "t2"));
		expect(runs(a.ed, "t2").flat().map((x) => x.italic)).toEqual([true, true, true, true]);
	});
});

