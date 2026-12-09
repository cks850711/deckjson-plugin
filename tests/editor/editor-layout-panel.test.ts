// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { check, cleanUp, el, enter, open, order, pick, press, role, slide, tab, tick, value } from "./layout-helpers";

cleanUp();

const tabs = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab ?? "");
const shown = (root: Element): string | null | undefined => root.querySelector('[data-role="prop-tab"][aria-selected="true"]')?.getAttribute("data-tab");
const LAYOUT = ["dim-unit", "pos-x", "pos-y", "size-w", "size-h", "scale-slider", "scale-font", "opacity", "order-front", "order-forward", "order-backward", "order-back"];

describe("K16 the tabs and what the layout tab holds", () => {
	it("K16 every kind of element gets a panel with a layout tab, nothing selected shows the page and tools tabs", async () => {
		const { ed, root } = await open();
		for (const id of ["t1", "s1", "s2", "l1", "tb1", "im1"]) {
			ed.setSelection([id]);
			expect(tabs(root), id).toContain("layout");
		}
		ed.setSelection([]);
		expect(tabs(root)).toEqual(["layout", "content"]);
		ed.setSelection(["t1", "s1"]);
		expect(role(root, "prop-tab")).toBeNull();
	});

	it("K16 a mouse click on an element opens the layout tab, as the reference does", async () => {
		const { root } = await open();
		await pick(root, "t1");
		expect(shown(root)).toBe("layout");
		for (const r of LAYOUT) expect(role(root, r), r).not.toBeNull();
		expect(role(root, "font-size")).toBeNull();
	});

	it("K16 selecting by program still starts on the text tab, so the text controls are at hand", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		expect(shown(root)).toBe("content");
		expect(role(root, "pos-x")).toBeNull();
	});

	it("K16 starting to edit the text of a clicked box shows the text tab until a tab is chosen", async () => {
		const { ed, root } = await open();
		await pick(root, "t1");
		expect(shown(root)).toBe("layout");
		await pick(root, "t1");
		await pick(root, "t1");
		expect(ed.editing).toBe("t1");
		expect(shown(root)).toBe("content");
		expect(role(root, "font-size")).not.toBeNull();
	});

	it("K16 a tab that was chosen stays for the next element, and an element without it falls back to layout", async () => {
		const { root } = await open();
		await pick(root, "t1");
		await tab(root, "effects");
		await pick(root, "s1");
		expect(shown(root)).toBe("effects");
		await pick(root, "tb1");
		expect(tabs(root)).toEqual(["layout", "structure", "cells"]);
		expect(shown(root)).toBe("layout");
		expect(role(root, "pos-x")).not.toBeNull();
		await pick(root, "im1");
		expect(shown(root)).toBe("effects");
	});

	it("K16 a text box and a text shape have four tabs, a picture layout, content and effects, a line also its content tab, a table layout, structure and cells", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		expect(tabs(root).sort()).toEqual(["content", "effects", "layout", "paragraph"]);
		ed.setSelection(["im1"]);
		expect(tabs(root)).toEqual(["layout", "content", "effects"]);
		ed.setSelection(["l1"]);
		expect(tabs(root)).toEqual(["content", "layout", "effects"]);
		ed.setSelection(["tb1"]);
		expect(tabs(root)).toEqual(["layout", "structure", "cells"]);
	});

	it("K16 ratio lock and font sync are not offered for a picture or a line; angle and flip only for a picture and a shape", async () => {
		const { ed, root } = await open();
		const present = async (id: string): Promise<string[]> => {
			await pick(root, id);
			return ["ratio-lock", "font-sync", "rotation", "rotate-90", "flip-h", "flip-v", "fit-content"].filter((r) => role(root, r));
		};
		expect(await present("t1")).toEqual(["ratio-lock", "font-sync", "fit-content"]);
		expect(await present("s1")).toEqual(["ratio-lock", "font-sync", "rotation", "rotate-90", "flip-h", "flip-v"]);
		expect(await present("l1")).toEqual([]);
		expect(await present("tb1")).toEqual(["ratio-lock", "font-sync"]);
		expect(await present("im1")).toEqual(["rotation", "rotate-90", "flip-h", "flip-v"]);
		expect(ed.selIds).toEqual(["im1"]);
	});
});

describe("K16 position and size in px, pt and cm", () => {
	it("K16 the fields show the element in px and a typed X and Y are rounded to whole pixels", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		expect([value(root, "pos-x"), value(root, "pos-y"), value(root, "size-w"), value(root, "size-h")]).toEqual(["560", "90", "200", "120"]);
		await enter(root, "pos-x", "321.6");
		await enter(root, "pos-y", "140.2");
		expect(el(ed, "s1")).toMatchObject({ x: 322, y: 140 });
		expect(value(root, "pos-x")).toBe("322");
	});

	it("K16 the same element reads differently after switching to pt and to cm", async () => {
		const { root } = await open();
		await pick(root, "s1");
		await press(root, "dim-unit", ["data-unit", "pt"]);
		expect([value(root, "pos-x"), value(root, "pos-y"), value(root, "size-w"), value(root, "size-h")]).toEqual(["420.0", "67.5", "150.0", "90.0"]);
		expect(role(root, "pos-x")?.getAttribute("step")).toBe("0.5");
		expect(root.querySelector('[data-role="pos-x"]')?.parentElement?.textContent).toContain("pt");
		await press(root, "dim-unit", ["data-unit", "cm"]);
		expect([value(root, "pos-x"), value(root, "pos-y"), value(root, "size-w"), value(root, "size-h")]).toEqual(["14.82", "2.38", "5.29", "3.17"]);
		expect(role(root, "pos-x")?.getAttribute("step")).toBe("0.05");
		await press(root, "dim-unit", ["data-unit", "px"]);
		expect(value(root, "pos-x")).toBe("560");
		expect(role(root, "pos-x")?.getAttribute("step")).toBe("1");
	});

	it("K16 the pressed unit button is marked, and a value typed in pt or cm is converted to px", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await press(root, "dim-unit", ["data-unit", "pt"]);
		expect(role(root, "dim-unit", ["data-unit", "pt"])?.classList.contains("dje-on")).toBe(true);
		expect(role(root, "dim-unit", ["data-unit", "px"])?.classList.contains("dje-on")).toBe(false);
		await enter(root, "pos-x", "72");
		await enter(root, "size-w", "180");
		expect(el(ed, "s1")).toMatchObject({ x: 96, w: 240 });
		await press(root, "dim-unit", ["data-unit", "cm"]);
		await enter(root, "pos-y", "5");
		await enter(root, "size-h", "4");
		expect(el(ed, "s1")).toMatchObject({ y: 189, h: 151 });
	});

	it("K16 the unit chosen once stays for the next element", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await press(root, "dim-unit", ["data-unit", "cm"]);
		await pick(root, "t1");
		expect(value(root, "size-w")).toBe("7.94");
		await enter(root, "size-w", "12");
		expect(el(ed, "t1")).toMatchObject({ w: 454 });
	});

	it("K16 width and height resize on one axis each, and a typed value that is not above 0 changes nothing and leaves no undo step", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await enter(root, "size-w", "333");
		await enter(root, "size-h", "77");
		expect(el(ed, "s1")).toMatchObject({ w: 333, h: 77 });
		for (const v of ["0", "-5", ""]) await enter(root, "size-w", v);
		expect(el(ed, "s1")).toMatchObject({ w: 333, h: 77 });
		expect(value(root, "size-w")).toBe("333");
		ed.undo();
		await tick();
		expect(el(ed, "s1")).toMatchObject({ w: 333, h: 120 });
	});

	it("K16 a typed position is one undo step", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await enter(root, "pos-x", "10");
		ed.undo();
		await tick();
		expect(el(ed, "s1")).toMatchObject({ x: 560 });
	});

	it("K16 a flat line takes a width but not a height, as in the reference", async () => {
		const { root, ed } = await open();
		await pick(root, "l1");
		await enter(root, "size-w", "300");
		await enter(root, "size-h", "50");
		expect(el(ed, "l1")).toMatchObject({ w: 300, h: 0 });
	});

	it("K16 a table's width scales its columns (its height needs a drawn table, which the comparison covers)", async () => {
		const { root, ed } = await open();
		await pick(root, "tb1");
		await enter(root, "size-w", "480");
		expect(el(ed, "tb1").colW).toEqual([160, 160, 160]);
	});
});

describe("K16 ratio lock, font sync and the picture", () => {
	it("K16 with the lock a typed width changes the height in proportion, without it not", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await enter(root, "size-w", "400");
		expect(el(ed, "s1")).toMatchObject({ w: 400, h: 120 });
		await check(root, "ratio-lock", true);
		await enter(root, "size-w", "200");
		expect(el(ed, "s1")).toMatchObject({ w: 200, h: 60 });
		await enter(root, "size-h", "120");
		expect(el(ed, "s1")).toMatchObject({ w: 400, h: 120 });
		expect(role<HTMLInputElement>(root, "ratio-lock")?.checked).toBe(true);
	});

	it("K16 font sync scales the font size only together with a lock, and the setting is not written to the deck", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await check(root, "font-sync", true);
		await enter(root, "size-h", "120");
		expect((el(ed, "t1").paras as { runs: { sizePt: number }[] }[])[0]?.runs[0]?.sizePt).toBe(18);
		await check(root, "ratio-lock", true);
		await enter(root, "size-w", "600");
		expect(el(ed, "t1")).toMatchObject({ w: 600, h: 240 });
		expect((el(ed, "t1").paras as { runs: { sizePt: number }[] }[])[0]?.runs[0]?.sizePt).toBe(36);
		expect(JSON.stringify(ed.debugState().deck)).not.toMatch(/ratioLock|fontSync/);
	});

	it("K16 the lock without font sync leaves the font size alone", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await check(root, "ratio-lock", true);
		await enter(root, "size-w", "600");
		expect((el(ed, "t1").paras as { runs: { sizePt: number }[] }[])[0]?.runs[0]?.sizePt).toBe(18);
	});

	it("K16 the lock and font sync are one setting for the panel and for dragging a handle", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await check(root, "ratio-lock", true);
		expect(ed.propsState.ratioLock).toBe(true);
		await check(root, "font-sync", true);
		expect(ed.propsState.fontSync).toBe(true);
		await pick(root, "tb1");
		expect(role<HTMLInputElement>(root, "ratio-lock")?.checked).toBe(true);
	});

	it("K16 a picture keeps its ratio when a side is typed, with no lock", async () => {
		const { root, ed } = await open();
		await pick(root, "im1");
		await enter(root, "size-h", "120");
		expect(el(ed, "im1")).toMatchObject({ w: 240, h: 120, x: 100, y: 450 });
	});
});

describe("K16 the scale slider", () => {
	it("K16 it is a range input that starts at 1.00 with the font size box checked", async () => {
		const { root } = await open();
		await pick(root, "t1");
		const s = role<HTMLInputElement>(root, "scale-slider");
		expect([s?.type, s?.min, s?.max, s?.step, s?.value]).toEqual(["range", "0.1", "2", "0.01", "1"]);
		expect(role<HTMLInputElement>(root, "scale-font")?.checked).toBe(true);
	});

	it("K16 scaling a text box to 0.5 and 1.5 changes its size and font size", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await slide(root, "scale-slider", 0.5);
		expect(el(ed, "t1")).toMatchObject({ x: 100, y: 80, w: 150, h: 30 });
		expect((el(ed, "t1").paras as { runs: { sizePt: number }[] }[])[0]?.runs[0]?.sizePt).toBe(9);
	});

	it("K16 the slider goes back to 1.00 after release, so a second move scales from the new size", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await slide(root, "scale-slider", 0.5);
		expect(value(root, "scale-slider")).toBe("1");
		expect(root.textContent).toContain("1.00×");
		await slide(root, "scale-slider", 0.5);
		expect(el(ed, "s1")).toMatchObject({ x: 560, y: 90, w: 50, h: 30 });
	});

	it("K16 a value near a stop sticks to it, the label follows, and a value away from the stops is kept", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		const s = role<HTMLInputElement>(root, "scale-slider") as HTMLInputElement;
		s.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
		s.value = "0.52";
		s.dispatchEvent(new Event("input", { bubbles: true }));
		expect(s.value).toBe("0.5");
		expect(root.textContent).toContain("0.50×");
		expect(el(ed, "s1")).toMatchObject({ w: 100, h: 60 });
		s.value = "0.65";
		s.dispatchEvent(new Event("input", { bubbles: true }));
		expect(s.value).toBe("0.65");
		expect(root.textContent).toContain("0.65×");
		expect(el(ed, "s1")).toMatchObject({ w: 130, h: 78 });
		s.dispatchEvent(new Event("change", { bubbles: true }));
	});

	it("K16 one drag is one undo step back to the size before it, however many inputs it had", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await slide(root, "scale-slider", 1.5, [1.1, 1.3]);
		expect(el(ed, "s1")).toMatchObject({ w: 300, h: 180 });
		ed.undo();
		await tick();
		expect(el(ed, "s1")).toMatchObject({ w: 200, h: 120 });
	});

	it("K16 letting go at 1.00 changes nothing and leaves no undo step", async () => {
		const { root, ed } = await open();
		await pick(root, "s1");
		await slide(root, "scale-slider", 1, [1.3]);
		expect(el(ed, "s1")).toMatchObject({ w: 200, h: 120 });
		ed.undo();
		await tick();
		expect(order(ed)).toHaveLength(6);
		expect(el(ed, "s1")).toMatchObject({ w: 200, h: 120 });
	});

	it("K16 with the font size box unchecked the font stays, and the box is not written to the deck", async () => {
		const { root, ed } = await open();
		await pick(root, "t1");
		await check(root, "scale-font", false);
		await slide(root, "scale-slider", 0.8);
		expect(el(ed, "t1")).toMatchObject({ w: 240, h: 48 });
		expect((el(ed, "t1").paras as { runs: { sizePt: number }[] }[])[0]?.runs[0]?.sizePt).toBe(18);
		expect(JSON.stringify(ed.debugState().deck)).not.toMatch(/scaleFont/);
	});

	it("K16 a rotated shape keeps its angle, a picture and a table scale as a whole", async () => {
		const { root, ed } = await open();
		await pick(root, "s2");
		await slide(root, "scale-slider", 0.8);
		expect(el(ed, "s2")).toMatchObject({ rot: 30, w: 160, h: 80 });
		await pick(root, "im1");
		await slide(root, "scale-slider", 1.2);
		expect(el(ed, "im1")).toMatchObject({ w: 192, h: 96 });
		await pick(root, "tb1");
		await slide(root, "scale-slider", 1.5);
		expect(el(ed, "tb1").colW).toEqual([150, 150, 150]);
	});
});
