// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, dbl, el, enter, open, para, press, role, run, select, tab } from "./text-panel-helpers";

cleanUp();

const tabs = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab ?? "");

describe("the tabs of the text panel", () => {
	it("K15 a text box has four tabs, layout text paragraph effects, and starts on the text tab", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		expect(tabs(root).sort()).toEqual(["content", "effects", "layout", "paragraph"]);
		expect(root.querySelector('[data-role="prop-tab"][aria-selected="true"]')?.getAttribute("data-tab")).toBe("content");
		expect(role(root, "font-size")).not.toBeNull();
		expect(role(root, "char-spacing")).toBeNull();
	});

	it("K15 each control is on the tab the reference puts it on", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		for (const r of ["font-size", "line-spacing", "text-bold", "text-italic", "text-underline", "text-strike", "text-sup", "text-sub", "text-color", "text-highlight", "text-highlight-none", "text-inset", "no-wrap", "text-direction"]) {
			expect(role(root, r), r).not.toBeNull();
		}
		expect(root.querySelectorAll('[data-role="text-align"]')).toHaveLength(3);
		expect(root.querySelectorAll('[data-role="text-valign"]')).toHaveLength(3);
		await tab(root, "paragraph");
		for (const r of ["char-spacing", "font-face", "text-outline", "text-glow", "para-before", "para-after"]) expect(role(root, r), r).not.toBeNull();
		expect(root.querySelectorAll('[data-role="bullet-type"]')).toHaveLength(3);
		expect(role(root, "font-size")).toBeNull();
		await tab(root, "layout");
		expect(role(root, "fit-content")).not.toBeNull();
		await tab(root, "effects");
		expect(role(root, "fit-content")).toBeNull();
		expect(role(root, "text-bold")).toBeNull();
	});

	it("K15 a shape with text has the same tabs, named shape instead of text, and no fit button (only text boxes have one)", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1"]);
		expect(tabs(root)).toHaveLength(4);
		expect(role(root, "prop-tab", ["data-tab", "content"])?.textContent).toBe("形狀");
		await tab(root, "layout");
		expect(role(root, "fit-content")).toBeNull();
	});

	it("K15 the tab stays when another box is selected, and switching it does not end editing", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		ed.setSelection(["t2"]);
		expect(role(root, "char-spacing")).not.toBeNull();
		await dbl(root, "t2");
		const e = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
		role(root, "prop-tab", ["data-tab", "content"])?.dispatchEvent(e);
		expect(e.defaultPrevented).toBe(true);
		await tab(root, "content");
		expect(ed.debugState().editing).toBe("t2");
		expect(role(root, "font-size")).not.toBeNull();
	});

	it("K15 the outline colour and width rows appear only while outline is on, the indent row only with a list", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		expect(role(root, "outline-width")).toBeNull();
		expect(role(root, "bullet-level")).toBeNull();
		await check(root, "text-outline", true);
		expect(role(root, "outline-width")).not.toBeNull();
		expect(role(root, "outline-color")).not.toBeNull();
		expect(role(root, "glow-size")).toBeNull();
		await press(root, "bullet-type", ["data-type", "bullet"]);
		expect(role(root, "bullet-level")).not.toBeNull();
		await check(root, "text-outline", false);
		expect(role(root, "outline-width")).toBeNull();
		expect(run(ed, "t1")).not.toHaveProperty("outline");
	});

	it("K15 a colour button opens the palette right below it and the colour goes to that button's style", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await press(root, "text-highlight");
		expect(role(root, "palette-swatch")).not.toBeNull();
		await press(root, "palette-swatch", ["data-color", "E63946"]);
		expect(run(ed, "t1").highlight).toBe("E63946");
		expect(run(ed, "t1").color).toBeUndefined();
		await press(root, "text-highlight-none");
		expect(run(ed, "t1")).not.toHaveProperty("highlight");
		await tab(root, "paragraph");
		await check(root, "text-glow", true);
		await press(root, "glow-color");
		await press(root, "palette-swatch", ["data-color", "1F3A5F"]);
		expect(run(ed, "t1").glow).toEqual({ size: 8, color: "1F3A5F", opacity: 0.6 });
	});
});

describe("the limits of the fields, entered in the panel", () => {
	it("K15 inset is held to 0 to 72 and 0 removes it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await enter(root, "text-inset", "99");
		expect(el(ed, "t1").inset).toBe(72);
		await enter(root, "text-inset", "-3");
		expect(el(ed, "t1")).not.toHaveProperty("inset");
	});

	it("K15 character spacing is held to -5 to 30 and 0 removes it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		await enter(root, "char-spacing", "-9");
		expect(run(ed, "t1").charSpacing).toBe(-5);
		await enter(root, "char-spacing", "40");
		expect(run(ed, "t1").charSpacing).toBe(30);
		await enter(root, "char-spacing", "0");
		expect(run(ed, "t1")).not.toHaveProperty("charSpacing");
	});

	it("K15 space before and after are held to 0 to 72, on every paragraph of the box", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t2"]);
		await tab(root, "paragraph");
		await enter(root, "para-before", "100");
		await enter(root, "para-after", "5");
		expect([para(ed, "t2", 0).spaceBefore, para(ed, "t2", 1).spaceBefore]).toEqual([72, 72]);
		expect([para(ed, "t2", 0).spaceAfter, para(ed, "t2", 1).spaceAfter]).toEqual([5, 5]);
		await enter(root, "para-before", "0");
		expect(para(ed, "t2", 1)).not.toHaveProperty("spaceBefore");
	});

	it("K15 outline width is held to 0.25 to 8 and glow radius to 1 to 50, and the other values of the style stay", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		await check(root, "text-outline", true);
		await check(root, "text-glow", true);
		await enter(root, "outline-width", "20");
		await enter(root, "glow-size", "200");
		expect(run(ed, "t1").outline).toEqual({ size: 8, color: "FFFFFF" });
		expect(run(ed, "t1").glow).toEqual({ size: 50, color: "FFFF00", opacity: 0.6 });
		await enter(root, "outline-width", "0");
		expect((run(ed, "t1").outline as { size: number }).size).toBe(0.25);
	});

	it("K15 font size and line spacing are not held to the 6 to 96 and 0.5 to 5 the fields hint at", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await enter(root, "font-size", "120");
		expect(run(ed, "t1").sizePt).toBe(120);
		await enter(root, "line-spacing", "8");
		expect(el(ed, "t1").lineSpacing).toBe(8);
		await enter(root, "line-spacing", "0.2");
		expect(el(ed, "t1").lineSpacing).toBe(0.2);
	});

	it("K15 line spacing back to 1.2 removes the setting", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await enter(root, "line-spacing", "1.5");
		await enter(root, "line-spacing", "1.2");
		expect(el(ed, "t1")).not.toHaveProperty("lineSpacing");
		expect(role<HTMLInputElement>(root, "line-spacing")?.value).toBe("1.2");
	});

	it("K15 the indent level stops at 8 at the deepest and at 1 (level 0) at the shallowest", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await tab(root, "paragraph");
		await press(root, "bullet-type", ["data-type", "number"]);
		await press(root, "bullet-level", ["data-dir", "out"]);
		expect(para(ed, "t1").bullet).toEqual({ type: "number", level: 0 });
		for (let i = 0; i < 12; i++) await press(root, "bullet-level", ["data-dir", "in"]);
		expect(para(ed, "t1").bullet).toEqual({ type: "number", level: 8 });
		expect(root.textContent).toContain("9");
		await press(root, "bullet-type", ["data-type", "none"]);
		expect(para(ed, "t1")).not.toHaveProperty("bullet");
	});
});

describe("the text controls on a selection", () => {
	it("K15 strike, highlight, spacing and paragraph settings apply only to the characters and paragraphs selected, in one undo step each", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t2");
		select(ed, r, 1, 2, 1, 4);
		await press(root, "text-strike");
		expect(ed.history.canUndo()).toBe(true);
		expect((para(ed, "t2", 1).runs as { text: string; strike?: boolean }[]).map((x) => [x.text, x.strike])).toEqual([["Se", undefined], ["co", true], ["nd", undefined]]);
		expect(para(ed, "t2", 0).runs).toHaveLength(1);
		await tab(root, "paragraph");
		await enter(root, "para-before", "10");
		expect(para(ed, "t2", 0)).not.toHaveProperty("spaceBefore");
		expect(para(ed, "t2", 1).spaceBefore).toBe(10);
		expect(ed.debugState().editing).toBe("t2");
	});

	it("K15 text direction changes only the box, and horizontal removes it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await enter(root, "text-direction", "vert");
		expect(el(ed, "t1").vert).toBe("vert");
		await enter(root, "text-direction", "");
		expect(el(ed, "t1")).not.toHaveProperty("vert");
		await enter(root, "text-direction", "bogus");
		expect(el(ed, "t1")).not.toHaveProperty("vert");
	});
});
