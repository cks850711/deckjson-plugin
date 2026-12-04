// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { calls } from "./snapshot-fake";
import { chosen, cleanUp, deck, esc, format, modalOpen, open, press, scaleTo, text, wait, type Harness } from "./snapshot-helpers";
import { click, role, tick } from "./format-helpers";
import { pick, tab } from "./layout-helpers";

vi.mock("../../src/core/render/raster", async (importOriginal) => {
	const real = await importOriginal<typeof import("../../src/core/render/raster")>();
	const { fakeRasterize } = await import("./snapshot-fake");
	return { ...real, rasterizeSvg: fakeRasterize };
});

cleanUp();

// K05: two editors in one document (two Obsidian tabs) keep their own snapshot format and
// resolution, their own palette page, and their own open dialogs. The reference ran these through
// queries on the whole document, which read the first tab's controls. Every test here mounts the
// editors twice, each with its own root, and changes only one of them.

const shapes = () =>
	deck({
		pages: [
			{
				id: "p1",
				bg: "FFFFFF",
				elements: [text("t1", "page one"), { id: "sp1", type: "shape", shape: "rect", x: 100, y: 200, w: 200, h: 120, fill: "4D9DE0" }],
			},
		],
	});

/** Two editors on the same page, each in its own root. The same id prefix gives the same element ids everywhere. */
async function pair(prefixes: [string, string] = ["a", "b"]): Promise<[Harness, Harness]> {
	const a = await open({ deck: shapes(), idPrefix: prefixes[0] });
	const b = await open({ deck: shapes(), idPrefix: prefixes[1] });
	return [a, b];
}

const pages = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>('[data-role="palette-tab"]')).filter((n) => n.dataset.active === "true").map((n) => n.dataset.tab ?? "");
const palettes = (root: Element): number => root.querySelectorAll('[data-role="palette"]').length;
const ptab = async (root: Element, t: string): Promise<void> => {
	click(role(root, "palette-tab", ["data-tab", t]));
	await tick();
};
const openPalette = async (h: Harness): Promise<void> => {
	await pick(h.root, "sp1");
	await tab(h.root, "content");
	click(role(h.root, "fill-color"));
	await tick();
};
const fill = (h: Harness): unknown => (h.ed.elements().find((e) => e.id === "sp1") as unknown as { fill?: string }).fill;

describe("K05 the snapshot dialog of each tab keeps its own format and resolution", () => {
	it("K05 each tab starts on PNG and 2x, and a change in the first tab leaves the second one alone", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await press(b, "snap-open");
		expect(chosen(a)).toEqual({ format: "png", scale: "2" });
		expect(chosen(b)).toEqual({ format: "png", scale: "2" });
		await format(a, "jpeg");
		scaleTo(a, 3);
		expect(chosen(a)).toEqual({ format: "jpeg", scale: "3" });
		expect(chosen(b)).toEqual({ format: "png", scale: "2" });
	});

	it("K05 and the other way round: a change in the second tab leaves the first one alone", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await press(b, "snap-open");
		await format(a, "jpeg");
		scaleTo(a, 1);
		await format(b, "jpeg");
		scaleTo(b, 3);
		await format(b, "png");
		expect(chosen(b)).toEqual({ format: "png", scale: "3" });
		expect(chosen(a)).toEqual({ format: "jpeg", scale: "1" });
		scaleTo(a, 2);
		expect(chosen(b)).toEqual({ format: "png", scale: "3" });
	});

	it("K05 each tab takes its picture in its own format and size", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await press(b, "snap-open");
		await format(a, "jpeg");
		scaleTo(a, 1);
		scaleTo(b, 3);
		await press(b, "snap-current");
		await press(a, "snap-current");
		expect(a.saved.map((s) => s.name)).toEqual(["mine-1.jpg"]);
		expect(b.saved.map((s) => s.name)).toEqual(["mine-1.png"]);
		expect(a.saved[0]?.blob.type).toBe("image/jpeg");
		expect(b.saved[0]?.blob.type).toBe("image/png");
		expect(calls.map((c) => [c.w, c.format])).toEqual([[3840, "png"], [1280, "jpeg"]]);
	});

	it("K05 the zip of one tab follows its own choice, not the other tab's", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await press(b, "snap-open");
		await format(b, "jpeg");
		await press(a, "snap-all");
		await wait(100);
		expect(a.saved.map((s) => s.name)).toEqual(["mine-snapshots.zip"]);
		expect(b.saved).toEqual([]);
		expect(calls.map((c) => c.format)).toEqual(["png"]);
	});

	it("K05 the choices hold while the other tab opens, closes and takes a picture", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await format(a, "jpeg");
		scaleTo(a, 1);
		await press(b, "snap-open");
		await press(b, "snap-current");
		await press(b, "snap-open");
		await press(b, "snap-close");
		expect(chosen(a)).toEqual({ format: "jpeg", scale: "1" });
		expect(chosen(b)).toEqual({ format: "png", scale: "2" });
	});

	it("K05 the same holds when both tabs use the same id prefix and so the same ids", async () => {
		const [a, b] = await pair(["same", "same"]);
		await press(a, "snap-open");
		await press(b, "snap-open");
		await format(b, "jpeg");
		scaleTo(b, 3);
		expect(chosen(a)).toEqual({ format: "png", scale: "2" });
		expect(chosen(b)).toEqual({ format: "jpeg", scale: "3" });
		await press(a, "snap-current");
		expect(calls.map((c) => [c.w, c.format])).toEqual([[2560, "png"]]);
	});

	it("K05 opening and closing the dialog, and Escape, act on one tab only", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		expect(modalOpen(a)).toBe(true);
		expect(modalOpen(b)).toBe(false);
		expect(esc(b)).toBe(false); // nothing to close in the second tab, so the key is left to the shell
		expect(modalOpen(a)).toBe(true);
		await press(b, "snap-open");
		await press(a, "snap-close");
		expect(modalOpen(a)).toBe(false);
		expect(modalOpen(b)).toBe(true);
		expect(esc(b)).toBe(true);
		expect(modalOpen(b)).toBe(false);
	});
});

describe("K05 the palette page of each tab is its own", () => {
	it("K05 the page chosen in the first tab is not the page the second tab opens on", async () => {
		const [a, b] = await pair();
		await openPalette(a);
		expect(pages(a.root)).toEqual(["designer"]);
		await ptab(a.root, "open");
		expect(pages(a.root)).toEqual(["open"]);
		await openPalette(b);
		expect(pages(b.root)).toEqual(["designer"]);
		expect(a.ed.propsState.paletteTab).toBe("open");
		expect(b.ed.propsState.paletteTab).toBe("designer");
	});

	it("K05 and the other way round: a page chosen in the second tab does not move the first", async () => {
		const [a, b] = await pair();
		await openPalette(a);
		await ptab(a.root, "open");
		await openPalette(b);
		await ptab(b.root, "full");
		expect(pages(b.root)).toEqual(["full"]);
		expect(pages(a.root)).toEqual(["open"]);
		click(role(a.root, "fill-color")); // close it and open it again: it comes back on this tab's own page
		await tick();
		click(role(a.root, "fill-color"));
		await tick();
		expect(pages(a.root)).toEqual(["open"]);
		click(role(b.root, "fill-color"));
		await tick();
		click(role(b.root, "fill-color"));
		await tick();
		expect(pages(b.root)).toEqual(["full"]);
	});

	it("K05 an open palette is not opened, closed or written to from the other tab", async () => {
		const [a, b] = await pair();
		await openPalette(a);
		expect(palettes(a.root)).toBe(1);
		expect(palettes(b.root)).toBe(0);
		await pick(b.root, "sp1");
		await tab(b.root, "content");
		role(b.root, "stage-scroll")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		await tick();
		expect(palettes(a.root)).toBe(1); // a press in the second tab does not close the first tab's palette
		click(role(a.root, "palette-swatch", ["data-color", "E76F51"]));
		await tick();
		expect(fill(a)).toBe("E76F51");
		expect(palettes(a.root)).toBe(0);
		expect(fill(b)).toBe("4D9DE0");
	});

	it("K05 the swatches of a tab write to that tab's deck only", async () => {
		const [a, b] = await pair(["same", "same"]);
		await openPalette(a);
		await openPalette(b);
		await ptab(b.root, "open");
		click(role(b.root, "palette-swatch", ["data-color", "FA5252"]));
		await tick();
		expect(fill(b)).toBe("FA5252");
		expect(fill(a)).toBe("4D9DE0");
		expect(palettes(a.root)).toBe(1);
		expect(pages(a.root)).toEqual(["designer"]);
	});

	it("K05 the typed colour of the full-range page stays in its own tab", async () => {
		const [a, b] = await pair();
		await openPalette(a);
		await ptab(a.root, "full");
		await openPalette(b);
		await ptab(b.root, "full");
		const code = (h: Harness) => role<HTMLInputElement>(h.root, "palette-hex") as HTMLInputElement;
		code(a).value = "123456";
		code(a).dispatchEvent(new Event("input", { bubbles: true }));
		expect(code(a).value).toBe("123456");
		expect(code(b).value).toBe("4D9DE0");
		click(role(b.root, "palette-apply"));
		await tick();
		expect(fill(b)).toBe("4D9DE0");
		expect(fill(a)).toBe("4D9DE0");
		expect(palettes(a.root)).toBe(1);
	});
});

describe("K05 the grid panel of each tab is its own", () => {
	it("K05 the palette page and the colour chosen in one tab's grid panel are not the other tab's", async () => {
		const [a, b] = await pair();
		for (const h of [a, b]) {
			click(role(h.root, "grid-more"));
			click(role(h.root, "grid-color"));
		}
		await tick();
		expect(pages(a.root)).toEqual(["designer"]);
		await ptab(a.root, "open");
		expect(pages(a.root)).toEqual(["open"]);
		expect(pages(b.root)).toEqual(["designer"]);
		click(role(a.root, "palette-swatch", ["data-color", "FA5252"]));
		await tick();
		expect(a.ed.debugState().grid.color).toBe("FA5252");
		expect(b.ed.debugState().grid.color).toBe("ADB5BD");
		expect(palettes(b.root)).toBe(1);
	});
});

describe("K05 nothing a tab keeps lives outside the tab", () => {
	it("K05 the snapshot choice and the palette page are independent of each other and of the other tab together", async () => {
		const [a, b] = await pair();
		await openPalette(a);
		await ptab(a.root, "full");
		await press(b, "snap-open");
		await format(b, "jpeg");
		scaleTo(b, 3);
		await press(a, "snap-open");
		expect(chosen(a)).toEqual({ format: "png", scale: "2" });
		await openPalette(b);
		expect(pages(b.root)).toEqual(["designer"]);
		expect(pages(a.root)).toEqual(["full"]);
		expect(chosen(b)).toEqual({ format: "jpeg", scale: "3" });
	});

	it("K05 destroying one tab leaves the other with its choices", async () => {
		const [a, b] = await pair();
		await press(a, "snap-open");
		await format(a, "jpeg");
		await press(b, "snap-open");
		await format(b, "jpeg");
		scaleTo(b, 3);
		a.ed.destroy();
		expect(chosen(b)).toEqual({ format: "jpeg", scale: "3" });
		await press(b, "snap-current");
		expect(b.saved.map((s) => s.name)).toEqual(["mine-1.jpg"]);
	});
});
