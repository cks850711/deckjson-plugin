// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUpEditors, click, dbl, open, pick, pickColor, press, role, runs, select, setSize, tick, type Rec } from "./format-helpers";

cleanUpEditors();

describe("the property panel", () => {
	it("K14 shows the text controls for one selected text box or shape, and nothing for a line or no selection", async () => {
		const { ed, root } = await open();
		const props = role(root, "props") as HTMLElement;
		expect(role(props, "text-bold")).toBeNull();
		for (const id of ["t1", "s1"]) {
			ed.setSelection([id]);
			for (const r of ["prop-tab", "font-size", "text-bold", "text-italic", "text-underline", "text-color"]) expect(role(props, r)).not.toBeNull();
		}
		ed.setSelection(["l1"]);
		expect(role(props, "text-bold")).toBeNull();
		ed.setSelection(["t1", "t2"]);
		expect(role(props, "text-bold")).toBeNull();
	});

	it("K14 the tab is named for the element: text for a text box, shape for a shape; pressing it shows its section", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		expect(role(root, "prop-tab")?.dataset.tab).toBe("content");
		expect(role(root, "prop-tab")?.textContent).toBe("文字");
		ed.setSelection(["s1"]);
		expect(role(root, "prop-tab")?.textContent).toBe("形狀");
		click(role(root, "prop-tab", ["data-tab", "content"]));
		expect(role(root, "text-bold")).not.toBeNull();
	});

	it("K14 shows the style of the run at the selection and follows the selection without being rebuilt", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 1, 8, 1, 10);
		const b = role(root, "text-bold") as HTMLElement;
		expect(b.classList.contains("dje-on")).toBe(true);
		expect(b.getAttribute("aria-pressed")).toBe("true");
		expect(role<HTMLInputElement>(root, "font-size")?.value).toBe("16");
		select(ed, r, 0, 2);
		expect(role(root, "text-bold")).toBe(b);
		expect(b.classList.contains("dje-on")).toBe(false);
		expect(role<HTMLInputElement>(root, "font-size")?.value).toBe("20");
	});

	it("K14 the buttons keep focus and the selection in the text; the size field takes focus", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		for (const r of ["text-bold", "text-italic", "text-underline", "text-color", "prop-tab"]) {
			const e = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
			(role(root, r) as HTMLElement).dispatchEvent(e);
			expect(e.defaultPrevented, r).toBe(true);
		}
		const e = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
		(role(root, "font-size") as HTMLElement).dispatchEvent(e);
		expect(e.defaultPrevented).toBe(false);
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K14 the colour button opens a palette of swatches named by their 6-digit upper-case code, and picking one closes it", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 6, 0, 11);
		expect(role(root, "palette-swatch")).toBeNull();
		click(role(root, "text-color"));
		const codes = Array.from(root.querySelectorAll<HTMLElement>('[data-role="palette-swatch"]')).map((n) => n.dataset.color);
		expect(codes.length).toBeGreaterThanOrEqual(40);
		for (const c of codes) expect(c).toMatch(/^[0-9A-F]{6}$/);
		expect(codes).toContain("E63946");
		click(role(root, "palette-swatch", ["data-color", "E63946"]));
		await tick();
		expect(role(root, "palette-swatch")).toBeNull();
		expect(pick(runs(ed, "t1"), "color")).toEqual([[{ text: "Hello ", color: "1A1A1A" }, { text: "world", color: "E63946" }]]);
	});
});

describe("formatting the selected characters", () => {
	it("K14 bold, italic and underline apply only to the selection, and the selection and editing stay", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await press("text-bold", root);
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello", bold: true }, { text: " world", bold: false }]]);
		expect(ed.debugState().editing).toBe("t1");
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 5 });
		const again = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		expect(document.activeElement).toBe(again);
		await press("text-italic", root);
		await press("text-underline", root);
		expect(pick(runs(ed, "t1"), "italic", "underline")).toEqual([
			[{ text: "Hello", italic: true, underline: true }, { text: " world", italic: false, underline: undefined }],
		]);
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 5 });
	});

	it("K14 pressing bold again on a bold selection turns it off, and on a part of a bold run only that part", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 1, 7, 1, 9);
		await press("text-bold", root);
		expect(pick(runs(ed, "t2"), "bold")[1]).toEqual([{ text: "Second bo", bold: false }, { text: "ld", bold: true }, { text: " tail", bold: false }]);
		await press("text-bold", root);
		expect(pick(runs(ed, "t2"), "bold")[1]).toEqual([{ text: "Second ", bold: false }, { text: "bold", bold: true }, { text: " tail", bold: false }]);
	});

	it("K14 a size typed in the panel and a colour from the palette apply to the selection only", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await setSize(root, "28");
		expect(pick(runs(ed, "t1"), "sizePt")).toEqual([[{ text: "Hello", sizePt: 28 }, { text: " world", sizePt: 18 }]]);
		await pickColor(root, "2D6A4F");
		expect(pick(runs(ed, "t1"), "sizePt", "color")[0]?.[0]).toEqual({ text: "Hello", sizePt: 28, color: "2D6A4F" });
		expect(ed.debugState().textSel).toEqual({ p0: 0, o0: 0, p1: 0, o1: 5 });
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K14 a size that is not a number, or not above zero, changes nothing", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		for (const v of ["", "abc", "0", "-4"]) await setSize(root, v);
		expect(pick(runs(ed, "t1"), "sizePt")).toEqual([[{ text: "Hello world", sizePt: 18 }]]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K14 a selection over two paragraphs is formatted in both", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 0, 6, 1, 3);
		await press("text-italic", root);
		await setSize(root, "12");
		expect(pick(runs(ed, "t2"), "italic", "sizePt")).toEqual([
			[{ text: "First ", italic: false, sizePt: 20 }, { text: "paragraph", italic: true, sizePt: 12 }],
			[
				{ text: "Sec", italic: true, sizePt: 12 },
				{ text: "ond ", italic: false, sizePt: 16 },
				{ text: "bold", italic: false, sizePt: 16 },
				{ text: " tail", italic: false, sizePt: 16 },
			],
		]);
	});

	it("K14 a shape's text can be formatted too", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "s2");
		select(ed, r, 0, 0, 0, 3);
		await press("text-bold", root);
		await pickColor(root, "1F3A5F");
		expect(pick(runs(ed, "s2"), "bold", "color")[0]).toEqual([
			{ text: "abc", bold: true, color: "1F3A5F" },
			{ text: "def", bold: false, color: "FFFFFF" },
		]);
	});

	it("K14 clicking a panel field does not end editing and the selection stays", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 1, 2, 1, 10);
		(role(root, "font-size") as HTMLElement).focus();
		await tick();
		await tick();
		expect(ed.debugState().editing).toBe("t2");
		expect(ed.debugState().textSel).toEqual({ p0: 1, o0: 2, p1: 1, o1: 10 });
		await setSize(root, "30");
		expect(pick(runs(ed, "t2"), "sizePt", "bold")[1]).toEqual([
			{ text: "Se", sizePt: 16, bold: false },
			{ text: "cond ", sizePt: 30, bold: false },
			{ text: "bol", sizePt: 30, bold: true },
			{ text: "d", sizePt: 16, bold: true },
			{ text: " tail", sizePt: 16, bold: false },
		]);
	});

	it("K14 typing carries on in the same box after a format", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await press("text-bold", root);
		const again = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		(again.querySelector("[data-r]")?.firstChild as Text).data = "Howdy";
		again.dispatchEvent(new InputEvent("input", { bubbles: true }));
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Howdy", bold: true }, { text: " world", bold: false }]]);
	});
});

describe("undo and the whole element", () => {
	it("K14 a format is one undo step; typing before it is another", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		(r.querySelector("[data-r]")?.firstChild as Text).data = "Hello there";
		r.dispatchEvent(new InputEvent("input", { bubbles: true }));
		select(ed, r, 0, 0, 0, 5);
		await press("text-bold", root);
		expect(pick(runs(ed, "t1"), "bold")[0]?.[0]).toEqual({ text: "Hello", bold: true });
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello there", bold: false }]]);
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: undefined }]]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K14 the first format of an edit leaves one step, and typing after it adds none", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await press("text-bold", root);
		const again = root.querySelector<HTMLElement>('[contenteditable="true"]') as HTMLElement;
		(again.querySelector("[data-r]")?.firstChild as Text).data = "Howdy";
		again.dispatchEvent(new InputEvent("input", { bubbles: true }));
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t1"), "bold")).toEqual([[{ text: "Hello world", bold: undefined }]]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K14 with no text selected a format applies to the whole box, and with a caret only it waits for typing (K42)", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t2"]);
		await press("text-italic", root);
		expect(pick(runs(ed, "t2"), "italic").flat().map((r) => r.italic)).toEqual([true, true, true, true]);
		ed.undo();
		await tick();
		expect(pick(runs(ed, "t2"), "italic").flat().map((r) => r.italic)).toEqual([undefined, undefined, undefined, undefined]);
		const r = await dbl(root, "t2");
		select(ed, r, 1, 4);
		await press("text-underline", root);
		expect(runs(ed, "t2").flat().map((x) => x.underline)).toEqual([undefined, undefined, undefined, undefined]);
		expect(ed.debugState().textSel).toEqual({ p0: 1, o0: 4, p1: 1, o1: 4 });
	});

	it("K14 a format with a panel button is ignored for an element without text", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		await press("text-bold", root);
		expect((ed.elements().find((e) => e.id === "s1") as unknown as Rec).paras).toBeUndefined();
		expect(ed.history.canUndo()).toBe(false);
	});
});

