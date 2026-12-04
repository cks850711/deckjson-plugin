// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { calls } from "./snapshot-fake";
import { chosen, cleanUp, click, esc, format, modal, modalOpen, open, press, role, scaleTo, scales, wait } from "./snapshot-helpers";

vi.mock("../../src/core/render/raster", async (importOriginal) => {
	const real = await importOriginal<typeof import("../../src/core/render/raster")>();
	const { fakeRasterize } = await import("./snapshot-fake");
	return { ...real, rasterizeSvg: fakeRasterize };
});

cleanUp();

describe("K40 the snapshot dialog", () => {
	it("K40 the toolbar has a snapshot button and the dialog is closed", async () => {
		const h = await open();
		expect(role(h.root, "snap-open")).not.toBeNull();
		expect(modal(h)).not.toBeNull();
		expect(modalOpen(h)).toBe(false);
	});

	it("K40 the button opens the dialog with PNG and 2x chosen, and 1x, 2x, 3x to choose from", async () => {
		const h = await open();
		await press(h, "snap-open");
		expect(modalOpen(h)).toBe(true);
		expect(chosen(h)).toEqual({ format: "png", scale: "2" });
		expect(scales(h)).toEqual(["1", "2", "3"]);
		expect(role(h.root, "snap-current")).not.toBeNull();
		expect(role(h.root, "snap-all")).not.toBeNull();
		expect(role(h.root, "snap-close")).not.toBeNull();
	});

	it("K40 there are two format choices, PNG and JPG, and exactly one is chosen at a time", async () => {
		const h = await open();
		await press(h, "snap-open");
		const radios = Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="snap-format"]'));
		expect(radios.map((r) => [r.type, r.dataset.format])).toEqual([["radio", "png"], ["radio", "jpeg"]]);
		await format(h, "jpeg");
		expect(radios.map((r) => r.checked)).toEqual([false, true]);
		await format(h, "png");
		expect(radios.map((r) => r.checked)).toEqual([true, false]);
	});

	it("K40 JPG and 3x are shown when chosen, and PNG again after JPG", async () => {
		const h = await open();
		await press(h, "snap-open");
		await format(h, "jpeg");
		scaleTo(h, 3);
		expect(chosen(h)).toEqual({ format: "jpeg", scale: "3" });
		await format(h, "png");
		expect(chosen(h)).toEqual({ format: "png", scale: "3" });
	});

	it("K40 the choices are still there when the dialog is opened again", async () => {
		const h = await open();
		await press(h, "snap-open");
		await format(h, "jpeg");
		scaleTo(h, 1);
		await press(h, "snap-close");
		expect(modalOpen(h)).toBe(false);
		await press(h, "snap-open");
		expect(chosen(h)).toEqual({ format: "jpeg", scale: "1" });
	});

	it("K40 the close button closes the dialog and takes no picture", async () => {
		const h = await open();
		await press(h, "snap-open");
		await press(h, "snap-close");
		expect(modalOpen(h)).toBe(false);
		expect(h.saved).toEqual([]);
		expect(calls).toEqual([]);
	});

	it("K40 Escape closes the dialog first, takes no picture, and leaves the selection alone", async () => {
		const h = await open();
		h.ed.setSelection(["t1"]);
		await press(h, "snap-open");
		expect(esc(h)).toBe(true);
		expect(modalOpen(h)).toBe(false);
		expect(h.ed.selIds).toEqual(["t1"]);
		expect(h.saved).toEqual([]);
		expect(esc(h)).toBe(true);
		expect(h.ed.selIds).toEqual([]);
	});

	it("K40 a press on the dark area closes the dialog, a press inside the box does not", async () => {
		const h = await open();
		await press(h, "snap-open");
		click(modal(h)?.querySelector(".dje-json-box") ?? null);
		await wait(0);
		expect(modalOpen(h)).toBe(true);
		click(modal(h));
		await wait(0);
		expect(modalOpen(h)).toBe(false);
		expect(h.saved).toEqual([]);
	});

	it("K40 the slide's keys are not the slide's while the dialog is open", async () => {
		const h = await open();
		h.ed.setSelection(["t1"]);
		await press(h, "snap-open");
		const used = h.ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
		expect(used).toBe(false);
		expect(h.ed.page().elements.map((e) => e.id)).toEqual(["t1"]);
	});

	it("K40 the dialog is in English when the interface is", async () => {
		const h = await open({ lang: "en" });
		await press(h, "snap-open");
		const label = (r: string) => role(h.root, r)?.textContent.trim();
		expect(label("snap-current")).toBe("This slide");
		expect(label("snap-all")).toBe("All (zip)");
		expect(modal(h)?.textContent).toContain("Export snapshot");
		expect(modal(h)?.textContent).toContain("Resolution");
		expect(role(h.root, "snap-open")?.title).toBe("Export snapshot as PNG/JPG");
	});

	it("K40 each editor keeps its own choices, so two tabs do not touch each other", async () => {
		const a = await open({ idPrefix: "a" });
		const b = await open({ idPrefix: "b" });
		await press(a, "snap-open");
		await format(a, "jpeg");
		scaleTo(a, 3);
		await press(b, "snap-open");
		expect(chosen(b)).toEqual({ format: "png", scale: "2" });
		expect(chosen(a)).toEqual({ format: "jpeg", scale: "3" });
		await press(a, "snap-close");
		expect(modalOpen(b)).toBe(true);
	});

	it("K40 taking the editor away takes the dialog with it", async () => {
		const h = await open();
		h.ed.destroy();
		expect(role(h.root, "snap-modal")).toBeNull();
	});
});
