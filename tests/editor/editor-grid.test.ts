// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { GRID_DEFAULTS, MM_PX } from "../../src/core/model/grid";
import { cleanUp, enter, open, press, role, slideOf, tick } from "./view-helpers";

cleanUp();

const grid = (ed: Awaited<ReturnType<typeof open>>["ed"]) => ed.debugState().grid;
const flag = (root: Element, r: string) => role(root, r)?.dataset.on === "true";
const popOpen = (root: Element): boolean => {
	const p = role(root, "grid-pop");
	return !!p && !p.hidden;
};
const input = (root: Element, r: string) => role<HTMLInputElement>(root, r) as HTMLInputElement;
const swatch = (root: Element, hex: string) => root.querySelector<HTMLElement>(`[data-role="palette-swatch"][data-color="${hex}"]`) as HTMLElement;

describe("K30 the grid buttons in the floating bar", () => {
	it("K30 the grid starts off, snapping on, with the reference's defaults", async () => {
		const { ed, root } = await open();
		expect(grid(ed)).toEqual({ on: false, snap: true, size: (5 * 96) / 25.4, sub: 5, major: 10, color: "ADB5BD" });
		expect(flag(root, "grid-toggle")).toBe(false);
		expect(flag(root, "grid-snap-toggle")).toBe(false);
		expect(role(root, "grid-layer")).toBeNull();
	});
	it("K30 the grid button shows the grid, a layer of lines over the slide, and a second press hides it", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		expect(grid(ed).on).toBe(true);
		expect(flag(root, "grid-toggle")).toBe(true);
		const layer = role(root, "grid-layer");
		expect(layer && slideOf(root).contains(layer)).toBe(true);
		expect(layer?.querySelectorAll("path")).toHaveLength(3);
		await press(root, "grid-toggle");
		expect(grid(ed).on).toBe(false);
		expect(role(root, "grid-layer")).toBeNull();
	});
	it("K30 the lines are drawn in the grid's colour and the layer cannot be hit with the pointer", async () => {
		const { root } = await open();
		await press(root, "grid-toggle");
		const layer = role(root, "grid-layer") as unknown as SVGElement;
		expect(layer.querySelector("path")?.getAttribute("stroke")).toBe("#ADB5BD");
		expect(layer.getAttribute("width")).toBe("1280");
		expect(layer.getAttribute("height")).toBe("720");
		expect(layer.classList.contains("dje-grid-layer")).toBe(true);
	});
	it("K30 the layer is drawn again after the page is drawn again and sits under the editing aids", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		ed.openPage("p2");
		await tick();
		const layer = role(root, "grid-layer");
		expect(layer).not.toBeNull();
		const kids = Array.from(slideOf(root).children);
		expect(kids.indexOf(layer as Element)).toBeLessThan(kids.indexOf(root.querySelector(".dje-overlay") as Element));
	});
	it("K30 the snap button is disabled while there is no grid and lit while there is one with snapping", async () => {
		const { ed, root } = await open();
		expect(role<HTMLButtonElement>(root, "grid-snap-toggle")?.disabled).toBe(true);
		await press(root, "grid-toggle");
		expect(role<HTMLButtonElement>(root, "grid-snap-toggle")?.disabled).toBe(false);
		expect(flag(root, "grid-snap-toggle")).toBe(true);
		await press(root, "grid-snap-toggle");
		expect(grid(ed).snap).toBe(false);
		expect(flag(root, "grid-snap-toggle")).toBe(false);
		await press(root, "grid-snap-toggle");
		expect(grid(ed).snap).toBe(true);
		expect(flag(root, "grid-snap-toggle")).toBe(true);
	});
	it("K30 hiding the grid keeps the snapping choice for when it comes back", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-snap-toggle");
		await press(root, "grid-toggle");
		await press(root, "grid-toggle");
		expect(grid(ed)).toMatchObject({ on: true, snap: false });
	});
	it("K30 a press on the disabled snap button changes nothing", async () => {
		const { ed, root } = await open();
		await press(root, "grid-snap-toggle");
		expect(grid(ed).snap).toBe(true);
	});
	it("K30 the grid is a view setting: no undo step, no change in the deck, undo does not touch it", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const before = JSON.stringify(ed.debugState().deck);
		await press(root, "grid-toggle");
		await press(root, "grid-more");
		await press(root, "grid-preset");
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		ed.undo();
		await tick();
		expect(grid(ed).on).toBe(true);
	});
	it("K30 changing the page keeps the grid", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		ed.openPage("p2");
		await tick();
		expect(grid(ed).on).toBe(true);
	});
});

describe("K30 the grid settings panel", () => {
	it("K30 the little arrow opens the panel and a second press closes it", async () => {
		const { root } = await open();
		expect(popOpen(root)).toBe(false);
		await press(root, "grid-more");
		expect(popOpen(root)).toBe(true);
		await press(root, "grid-more");
		expect(popOpen(root)).toBe(false);
	});
	it("K30 the panel's show and snap boxes agree with the bar's buttons", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		expect(input(root, "grid-pop-on").checked).toBe(false);
		expect(input(root, "grid-pop-snap").disabled).toBe(true);
		expect(input(root, "grid-pop-snap").checked).toBe(true);
		input(root, "grid-pop-on").click();
		expect(grid(ed).on).toBe(true);
		expect(flag(root, "grid-toggle")).toBe(true);
		expect(input(root, "grid-pop-snap").disabled).toBe(false);
		input(root, "grid-pop-snap").click();
		expect(grid(ed).snap).toBe(false);
		expect(flag(root, "grid-snap-toggle")).toBe(false);
		await press(root, "grid-snap-toggle");
		expect(input(root, "grid-pop-snap").checked).toBe(true);
	});
	it("K30 the show box turns the grid off again", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-more");
		expect(input(root, "grid-pop-on").checked).toBe(true);
		input(root, "grid-pop-on").click();
		expect(grid(ed).on).toBe(false);
	});
	it("K30 the panel shows the starting values: 5 mm lit, 5 mm in the box, every 5th and 10th line", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		expect(Number(input(root, "grid-size").value)).toBe(5);
		expect(input(root, "grid-unit").value).toBe("mm");
		expect(Number(input(root, "grid-sub").value)).toBe(5);
		expect(Number(input(root, "grid-major").value)).toBe(10);
		const lit = Array.from(root.querySelectorAll<HTMLElement>('[data-role="grid-preset"]')).filter((b) => b.dataset.on === "true").map((b) => b.dataset.size);
		expect(lit).toEqual(["5"]);
		expect(role(root, "grid-color")?.style.background).toMatch(/adb5bd|173, 181, 189/i);
	});
	it("K30 four preset buttons give 1, 2, 5 and 10 mm and the lit one follows", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		for (const mm of [1, 2, 10, 5]) {
			(root.querySelector(`[data-role="grid-preset"][data-size="${mm}"]`) as HTMLElement).click();
			expect(grid(ed).size).toBeCloseTo(mm * MM_PX, 9);
			const lit = Array.from(root.querySelectorAll<HTMLElement>('[data-role="grid-preset"]')).filter((b) => b.dataset.on === "true").map((b) => b.dataset.size);
			expect(lit).toEqual([String(mm)]);
		}
	});
	it("K30 a custom size lights no preset unless it equals one", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-size", "7.5");
		expect(grid(ed).size).toBeCloseTo(7.5 * MM_PX, 9);
		expect(root.querySelectorAll('[data-role="grid-preset"][data-on="true"]')).toHaveLength(0);
		await enter(root, "grid-size", "2");
		expect(root.querySelector('[data-role="grid-preset"][data-size="2"]')?.getAttribute("data-on")).toBe("true");
	});
	it("K30 the unit only changes how the size is shown", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		expect(grid(ed).size).toBeCloseTo(5 * MM_PX, 9);
		expect(Number(input(root, "grid-size").value)).toBe(18.898);
		await enter(root, "grid-size", "17");
		expect(grid(ed).size).toBe(17);
		await enter(root, "grid-unit", "cm");
		expect(grid(ed).size).toBe(17);
		expect(Number(input(root, "grid-size").value)).toBe(0.45);
	});
	it("K30 points and centimetres are taken as typed", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-unit", "pt");
		await enter(root, "grid-size", "12");
		expect(grid(ed).size).toBeCloseTo(16, 9);
		await enter(root, "grid-unit", "cm");
		await enter(root, "grid-size", "1");
		expect(grid(ed).size).toBeCloseTo(96 / 2.54, 9);
	});
	it("K30 a size under 1 pixel becomes 1 and over 800 pixels becomes 800, and the box shows it", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		await enter(root, "grid-size", "0.5");
		expect(grid(ed).size).toBe(1);
		expect(Number(input(root, "grid-size").value)).toBe(1);
		await enter(root, "grid-size", "5000");
		expect(grid(ed).size).toBe(800);
		expect(Number(input(root, "grid-size").value)).toBe(800);
	});
	it("K30 a size that is zero or not a number is refused and the box shows the size again", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		await enter(root, "grid-size", "17");
		await enter(root, "grid-size", "0");
		expect(grid(ed).size).toBe(17);
		expect(Number(input(root, "grid-size").value)).toBe(17);
		await enter(root, "grid-size", "");
		expect(Number(input(root, "grid-size").value)).toBe(17);
	});
	it("K30 the fine and thick line intervals are whole numbers from 1 to 200", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-sub", "3");
		await enter(root, "grid-major", "4");
		expect(grid(ed)).toMatchObject({ sub: 3, major: 4 });
		await enter(root, "grid-sub", "2.6");
		expect(grid(ed).sub).toBe(3);
		await enter(root, "grid-sub", "300");
		await enter(root, "grid-major", "999");
		expect(grid(ed)).toMatchObject({ sub: 200, major: 200 });
	});
	it("K30 an interval box shows the value that was kept, not what was typed (the reference leaves the typed text)", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await enter(root, "grid-sub", "300");
		expect(input(root, "grid-sub").value).toBe("200");
		await enter(root, "grid-major", "2.6");
		expect(input(root, "grid-major").value).toBe("3");
		await enter(root, "grid-major", "0");
		expect(input(root, "grid-major").value).toBe("3");
		expect(grid(ed).major).toBe(3);
	});
	it("K30 the lines drawn follow the settings", async () => {
		const { root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		await enter(root, "grid-size", "100");
		await enter(root, "grid-sub", "2");
		await enter(root, "grid-major", "5");
		const [dash, fine, thick] = Array.from(role(root, "grid-layer")?.querySelectorAll("path") ?? []).map((p) => p.getAttribute("d") ?? "");
		expect(dash).toContain("M100 0V720");
		expect(fine).toContain("M200 0V720");
		expect(thick).toContain("M500 0V720");
	});
	it("K30 the reset button brings back size, intervals and colour but keeps the switches and the unit", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-snap-toggle");
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		await enter(root, "grid-size", "30");
		await enter(root, "grid-sub", "2");
		await enter(root, "grid-major", "4");
		await press(root, "grid-reset");
		expect(grid(ed)).toEqual({ ...GRID_DEFAULTS, on: true, snap: false });
		expect(input(root, "grid-unit").value).toBe("px");
		expect(Number(input(root, "grid-size").value)).toBe(18.898);
		expect(input(root, "grid-sub").value).toBe("5");
		expect(input(root, "grid-major").value).toBe("10");
	});
	it("K30 a press on the slide or anywhere outside the panel closes it, a press inside does not", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		input(root, "grid-size").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		expect(popOpen(root)).toBe(true);
		slideOf(root).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		expect(popOpen(root)).toBe(false);
	});
	it("K30 a press on the arrow itself is left to the arrow, which closes it", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		role(root, "grid-more")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		expect(popOpen(root)).toBe(true);
		await press(root, "grid-more");
		expect(popOpen(root)).toBe(false);
	});
});

describe("K30 the grid colour", () => {
	it("K30 the colour button opens the palette inside the panel, where every swatch can be reached", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		expect(root.querySelector('[data-role="palette"]')).toBeNull();
		await press(root, "grid-color");
		const pal = root.querySelector('[data-role="palette"]');
		expect(pal).not.toBeNull();
		expect(role(root, "grid-pop")?.contains(pal)).toBe(true);
	});
	it("K30 a swatch sets the colour, closes the palette and shows the colour on the button; the panel stays open", async () => {
		const { ed, root } = await open();
		await press(root, "grid-toggle");
		await press(root, "grid-more");
		await press(root, "grid-color");
		swatch(root, "1F3A5F").click();
		expect(grid(ed).color).toBe("1F3A5F");
		expect(root.querySelector('[data-role="palette"]')).toBeNull();
		expect(popOpen(root)).toBe(true);
		expect(role(root, "grid-color")?.style.background).toMatch(/1f3a5f|31, 58, 95/i);
		expect(role(root, "grid-layer")?.querySelector("path")?.getAttribute("stroke")).toBe("#1F3A5F");
	});
	it("K30 the palette's other pages work here too, and the page chosen is remembered", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await press(root, "grid-color");
		(root.querySelector('[data-role="palette-tab"][data-tab="full"]') as HTMLElement).click();
		const code = role<HTMLInputElement>(root, "palette-hex") as HTMLInputElement;
		expect(code.value).toBe("ADB5BD");
		code.value = "123abc";
		(role(root, "palette-apply") as HTMLElement).click();
		expect(grid(ed).color).toBe("123ABC");
		await press(root, "grid-color");
		expect(root.querySelector('[data-role="palette-tab"][data-tab="full"]')?.getAttribute("data-active")).toBe("true");
	});
	it("K30 a second press on the colour button closes the palette without changing the colour", async () => {
		const { ed, root } = await open();
		await press(root, "grid-more");
		await press(root, "grid-color");
		await press(root, "grid-color");
		expect(root.querySelector('[data-role="palette"]')).toBeNull();
		expect(grid(ed).color).toBe("ADB5BD");
	});
	it("K30 closing the panel closes the palette", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		await press(root, "grid-color");
		await press(root, "grid-more");
		expect(root.querySelector('[data-role="palette"]')).toBeNull();
	});
	it("K30 a press on a swatch is not a press outside the panel", async () => {
		const { root } = await open();
		await press(root, "grid-more");
		await press(root, "grid-color");
		swatch(root, "E76F51").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		expect(popOpen(root)).toBe(true);
	});
});

describe("K30 keeping the grid settings (not in the reference: the shell stores them)", () => {
	it("K30 mounting with saved settings starts from them, bad values replaced by the defaults", async () => {
		const { ed, root } = await open({ settings: { grid: { on: true, snap: false, size: 30, sub: 3, major: 6, color: "e76f51" } } });
		expect(grid(ed)).toEqual({ on: true, snap: false, size: 30, sub: 3, major: 6, color: "E76F51" });
		expect(role(root, "grid-layer")).not.toBeNull();
		const odd = await open({ settings: { grid: { on: "yes", size: -4, sub: 0, major: "a", color: 5 } } });
		expect(grid(odd.ed)).toEqual({ ...GRID_DEFAULTS, on: true });
	});
	it("K30 settings that are not there give the defaults", async () => {
		const { ed } = await open({ settings: { ratioLock: true } });
		expect(grid(ed)).toEqual(GRID_DEFAULTS);
	});
	it("K30 every change is reported to the shell with the full settings, and mounting reports nothing", async () => {
		const saved: unknown[] = [];
		const { root } = await open({ services: { saveGrid: (g) => saved.push(g) } });
		expect(saved).toHaveLength(0);
		await press(root, "grid-toggle");
		expect(saved.at(-1)).toEqual({ ...GRID_DEFAULTS, on: true });
		await press(root, "grid-snap-toggle");
		await press(root, "grid-more");
		await enter(root, "grid-sub", "3");
		expect(saved.at(-1)).toEqual({ ...GRID_DEFAULTS, on: true, snap: false, sub: 3 });
		await press(root, "grid-reset");
		expect(saved.at(-1)).toEqual({ ...GRID_DEFAULTS, on: true, snap: false });
		expect(saved).toHaveLength(4);
	});
	it("K30 what is reported is a copy: changing it does not change the editor", async () => {
		const saved: { color: string }[] = [];
		const { ed, root } = await open({ services: { saveGrid: (g) => saved.push(g) } });
		await press(root, "grid-toggle");
		(saved[0] as { color: string }).color = "000000";
		expect(grid(ed).color).toBe("ADB5BD");
	});
	it("K30 the settings the shell handed over are not changed by the editor", async () => {
		const given = { grid: { on: false, size: 30 } };
		const { root } = await open({ settings: given });
		await press(root, "grid-toggle");
		expect(given).toEqual({ grid: { on: false, size: 30 } });
	});
	it("K30 the unit shown is not kept: it is only how the size is written", async () => {
		const saved: unknown[] = [];
		const { root } = await open({ services: { saveGrid: (g) => saved.push(g) } });
		await press(root, "grid-more");
		await enter(root, "grid-unit", "px");
		expect(saved).toHaveLength(0);
	});
});

describe("K30 the English interface", () => {
	it("K30 the bar's tips and the panel are in English", async () => {
		const { root } = await open({ lang: "en" });
		await press(root, "grid-more");
		const text = (role(root, "grid-pop")?.textContent ?? "") + (role(root, "fit-width")?.textContent ?? "") + (role(root, "fit-height")?.textContent ?? "") + (role(root, "grid-toggle")?.title ?? "");
		expect(text).not.toMatch(/[㐀-鿿]/);
		expect(text).toContain("Fit W");
	});
});
