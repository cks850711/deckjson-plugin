// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUpEditors, dbl, key, open, pick, role, runs, select, tick } from "./format-helpers";

cleanUpEditors();

describe("Mod+B and Mod+I in the text editor", () => {
	it("K01 Cmd+B and Cmd+I make the selected characters bold and italic, and the key is taken", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		const b = key(r, "b", { code: "KeyB", metaKey: true });
		expect(b.defaultPrevented).toBe(true);
		await tick();
		const r2 = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		const i = key(r2, "i", { code: "KeyI", metaKey: true });
		expect(i.defaultPrevented).toBe(true);
		await tick();
		expect(pick(runs(ed, "t1"), "bold", "italic")).toEqual([[{ text: "Hello", bold: true, italic: true }, { text: " world", bold: false, italic: false }]]);
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 5 });
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K01 Ctrl+B works the same, a second press turns bold off, and the panel button follows", async () => {
		const { ed, root } = await open();
		let r = await dbl(root, "t1");
		select(ed, r, 0, 6, 0, 11);
		key(r, "b", { code: "KeyB", ctrlKey: true });
		await tick();
		expect(role(root, "text-bold")?.classList.contains("dje-on")).toBe(true);
		r = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		key(r, "b", { code: "KeyB", ctrlKey: true });
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: false }]]);
		expect(role(root, "text-bold")?.classList.contains("dje-on")).toBe(false);
	});

	it("K01 Mod+B is one undo step", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		key(r, "b", { code: "KeyB", metaKey: true });
		await tick();
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: undefined }]]);
	});

	it("K01 the shell's handler takes the key as well, without applying it a second time", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		const e = key(r, "b", { code: "KeyB", metaKey: true });
		expect(ed.handleKey(e)).toBe(true);
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello", bold: true }, { text: " world", bold: false }]]);
		expect(ed.history.canUndo()).toBe(true);
	});

	it("K01 a key that reaches only the shell's handler while editing is applied there", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 6, 0, 11);
		const e = new KeyboardEvent("keydown", { key: "i", code: "KeyI", metaKey: true, cancelable: true });
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		await tick();
		expect(pick(runs(ed, "t1"), "italic")).toEqual([[{ text: "Hello ", italic: false }, { text: "world", italic: true }]]);
	});

	it("K01 with a caret only, Mod+B bolds the whole box like the panel button", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 0, 3);
		key(r, "b", { code: "KeyB", metaKey: true });
		await tick();
		expect(pick(runs(ed, "t2"), "bold").flat().map((x) => x.bold)).toEqual([true, true, true, true]);
	});

	it("K01 other combinations, and keys during input method composition, are left alone", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		for (const init of [{ metaKey: true, shiftKey: true }, { metaKey: true, altKey: true }, {}] as KeyboardEventInit[]) {
			const e = key(r, "b", { code: "KeyB", ...init });
			expect(e.defaultPrevented).toBe(false);
			expect(ed.handleKey(e)).toBe(false);
		}
		r.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		expect(key(r, "b", { code: "KeyB", metaKey: true, isComposing: true }).defaultPrevented).toBe(false);
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: undefined }]]);
	});

	it("K01 outside text editing Mod+B is not taken", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		const e = new KeyboardEvent("keydown", { key: "b", code: "KeyB", metaKey: true, cancelable: true });
		expect(ed.handleKey(e)).toBe(false);
		expect(e.defaultPrevented).toBe(false);
	});
});
