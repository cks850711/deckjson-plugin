// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUpEditors, dbl, open, tick } from "./format-helpers";

// K03: Escape with a menu open closes only the menu; the selection stays until Escape is pressed
// with nothing open.

cleanUpEditors();
const press = (key: string) => new KeyboardEvent("keydown", { key, cancelable: true });
const role = (root: Element, r: string) => root.querySelector<HTMLElement>(`[data-role="${r}"]`);
const swatches = (root: Element) => root.querySelectorAll('[data-role="palette-swatch"]').length;

describe("Escape with a menu open", () => {
	it("K03 Escape with the shape gallery open closes it and keeps a two-element selection; the next Escape clears it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["s1", "s2"]);
		role(root, "add-shape")?.click();
		expect(role(root, "shape-gallery")).not.toBeNull();
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(role(root, "shape-gallery")).toBeNull();
		expect(ed.debugState().selection).toEqual(["s1", "s2"]);
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K03 Escape with the text colour palette open closes the palette and keeps the selection", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		role(root, "text-color")?.click();
		expect(swatches(root)).toBeGreaterThan(0);
		const e = press("Escape");
		expect(ed.handleKey(e)).toBe(true);
		expect(e.defaultPrevented).toBe(true);
		expect(swatches(root)).toBe(0);
		expect(role(root, "text-color")).not.toBeNull();
		expect(ed.debugState().selection).toEqual(["t1"]);
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K03 Escape with the palette open while text is edited closes the palette and keeps the edit", async () => {
		const { ed, root } = await open();
		await dbl(root, "t1");
		await tick();
		role(root, "text-color")?.click();
		expect(swatches(root)).toBeGreaterThan(0);
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(swatches(root)).toBe(0);
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K03 with the gallery and the palette both open, one Escape closes one menu at a time", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		role(root, "text-color")?.click();
		role(root, "add-shape")?.click();
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(role(root, "shape-gallery")).toBeNull();
		expect(swatches(root)).toBeGreaterThan(0);
		expect(ed.handleKey(press("Escape"))).toBe(true);
		expect(swatches(root)).toBe(0);
		expect(ed.debugState().selection).toEqual(["t1"]);
	});
});
