// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { boxOf, cleanUpEditors, click, cropping, dbl, dragOn, el, imageTab, key, open, ptr, role, slideOf, tick, wheel, type Rec } from "./crop-helpers";

cleanUpEditors();

const crop = (ed: Parameters<typeof el>[0], id: string) => el(ed, id).crop as Rec | undefined;

describe("K34 entering and leaving crop mode", () => {
	it("K34 double-clicking a picture enters crop mode: the whole picture is shown faded and a bright window sits on the frame", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		expect(cropping(ed)).toBe("a");
		const box = boxOf(root, "a");
		expect(box.dataset.cropping).toBe("true");
		expect(box.querySelector('[data-role="crop-image"]')).toBeTruthy();
		expect(box.querySelector('[data-role="crop-window"] img')).toBeTruthy();
		expect(root.querySelectorAll('[data-cropping="true"]')).toHaveLength(1);
	});

	it("K34 entering changes nothing in the picture and Enter right after changes nothing either", async () => {
		const { ed, root } = await open();
		const before = JSON.stringify(ed.debugState().deck);
		await dbl(root, "b");
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		key(ed, "Enter");
		await tick();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
	});

	it("K34 the Crop button in the panel enters, and the same button then reads Done and leaves", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		imageTab(root);
		const btn = role(root, "img-crop") as HTMLElement;
		expect(btn.dataset.state).toBe("enter");
		click(btn);
		await tick();
		expect(cropping(ed)).toBe("a");
		expect((role(root, "img-crop") as HTMLElement).dataset.state).toBe("done");
		click(role(root, "img-crop"));
		await tick();
		expect(cropping(ed)).toBeNull();
		expect((role(root, "img-crop") as HTMLElement).dataset.state).toBe("enter");
	});

	it("K34 Enter and Escape both finish, keep the framing, and Escape does not clear the selection", async () => {
		for (const k of ["Enter", "Escape"]) {
			const { ed, root } = await open();
			await dbl(root, "b");
			dragOn(root, boxOf(root, "b"), [650, 150], [700, 180]);
			const framed = JSON.stringify(crop(ed, "b"));
			const { e, used } = key(ed, k);
			await tick();
			expect(used).toBe(true);
			expect(e.defaultPrevented).toBe(true);
			expect(cropping(ed)).toBeNull();
			expect(JSON.stringify(crop(ed, "b"))).toBe(framed);
			expect(ed.debugState().selection).toEqual(["b"]);
			expect(boxOf(root, "b").dataset.cropping).toBeUndefined();
			expect(boxOf(root, "b").querySelector('[data-role="crop-window"]')).toBeNull();
		}
	});

	it("K34 pressing outside the picture finishes and then does what a press there does", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		slideOf(root).dispatchEvent(ptr("pointerdown", [1200, 650]));
		slideOf(root).dispatchEvent(ptr("pointerup", [1200, 650]));
		await tick();
		expect(cropping(ed)).toBeNull();
		expect(ed.debugState().selection).toEqual([]);
	});

	it("K34 pressing another element ends the crop and selects that element", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		boxOf(root, "t").dispatchEvent(ptr("pointerdown", [420, 510]));
		boxOf(root, "t").dispatchEvent(ptr("pointerup", [420, 510]));
		await tick();
		expect(cropping(ed)).toBeNull();
		expect(ed.debugState().selection).toEqual(["t"]);
	});

	it("K34 after finishing, a plain drag moves the picture again", async () => {
		const { ed, root } = await open();
		await dbl(root, "b");
		key(ed, "Enter");
		await tick();
		dragOn(root, boxOf(root, "b"), [650, 150], [690, 180]);
		expect(el(ed, "b")).toMatchObject({ x: 640, y: 130 });
	});

	it("K34 only a picture goes into crop mode", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t"]);
		expect(role(root, "img-crop")).toBeNull();
		expect(cropping(ed)).toBeNull();
	});

	it("K34 leaving for another page ends the crop mode", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		ed.deck.pages.push({ id: "p2", elements: [] } as never);
		ed.openPage("p2");
		await tick();
		expect(cropping(ed)).toBeNull();
		expect(root.querySelector('[data-cropping="true"]')).toBeNull();
	});
});

describe("K34 panning, zooming and pulling the frame", () => {
	it("K34 dragging inside the window moves the picture under it: right shows more of the left, and the picture's own box does not move", async () => {
		const { ed, root } = await open();
		await dbl(root, "b");
		/* Window 300 wide shows half the width, so the whole picture is 600 wide: 60 px is a tenth. */
		dragOn(root, role(root, "crop-window") as HTMLElement, [650, 150], [710, 150]);
		await tick();
		expect(crop(ed, "b")).toEqual({ l: 0.15, t: 0.1, r: 0.35, b: 0.2 });
		expect(el(ed, "b")).toMatchObject({ x: 600, y: 100, w: 300, h: 280 });
		expect(cropping(ed)).toBe("b");
	});

	it("K34 a pan is one undo step and undo goes back past it", async () => {
		const { ed, root } = await open();
		await dbl(root, "b");
		dragOn(root, role(root, "crop-window") as HTMLElement, [650, 150], [710, 150]);
		key(ed, "Enter");
		await tick();
		key(ed, "z", { ctrlKey: true });
		await tick();
		expect(crop(ed, "b")).toEqual({ l: 0.25, t: 0.1, r: 0.25, b: 0.2 });
	});

	it("K34 zoomed in, a picture pans under the window; the whole picture moved aside leaves a blank margin", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		for (let i = 0; i < 4; i++) wheel(root, -100);
		const zoomed = crop(ed, "a") as Rec;
		expect(zoomed).toBeTruthy();
		dragOn(root, role(root, "crop-window") as HTMLElement, [200, 200], [130, 200]);
		await tick();
		expect((crop(ed, "a") as Rec).l).toBeGreaterThan(zoomed.l as number);
		const { ed: ed2, root: root2 } = await open();
		await dbl(root2, "a");
		dragOn(root2, role(root2, "crop-window") as HTMLElement, [200, 200], [140, 200]);
		await tick();
		expect(crop(ed2, "a")).toEqual({ l: 0.16667, t: 0, r: -0.16667, b: 0 });
	});

	it("K34 the wheel zooms about the centre: up zooms in, down zooms out with blank margin; the page is not scrolled", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		const up = wheel(root, -100);
		expect(up.defaultPrevented).toBe(true);
		const c = crop(ed, "a") as Rec;
		expect(c.l).toBeCloseTo(c.r as number, 4);
		expect(c.l).toBeGreaterThan(0);
		wheel(root, 100);
		wheel(root, 100);
		const out = crop(ed, "a") as Rec;
		expect(out.l as number).toBeLessThan(0);
		expect(out.t as number).toBeLessThan(0);
	});

	it("K34 zooming stops at the smallest window and at three times the picture", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		for (let i = 0; i < 60; i++) wheel(root, -100);
		const small = crop(ed, "a") as Rec;
		expect(1 - (small.l as number) - (small.r as number)).toBeCloseTo(0.05, 3);
		for (let i = 0; i < 120; i++) wheel(root, 100);
		const big = crop(ed, "a") as Rec;
		expect(1 - (big.l as number) - (big.r as number)).toBeCloseTo(3, 3);
	});

	it("K34 Ctrl and the wheel is the view's zoom and does not crop", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		wheel(root, -100, { ctrlKey: true });
		expect(crop(ed, "a")).toBeUndefined();
	});

	it("K34 the wheel does nothing when no picture is in crop mode", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		const e = wheel(root, -100);
		expect(e.defaultPrevented).toBe(false);
		expect(crop(ed, "a")).toBeUndefined();
	});

	it("K34 pulling a corner in moves only the frame: the picture stays where it was drawn, and the crop follows", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		ed.setSelection(["a"]);
		const se = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-dir="se"]') as HTMLElement;
		/* Frame 360 x 240 at (100, 100); the picture fills it. Pull the south-east corner 100 left. */
		dragOn(root, se, [460, 340], [360, 340]);
		await tick();
		expect(el(ed, "a")).toMatchObject({ x: 100, y: 100, w: 260, h: 240 });
		const c = crop(ed, "a") as Rec;
		expect(c.l).toBeCloseTo(0, 4);
		expect(c.r).toBeCloseTo(100 / 360, 4);
		expect(c.t).toBeCloseTo(0, 4);
		expect(c.b).toBeCloseTo(0, 4);
		expect(cropping(ed)).toBe("a");
	});

	it("K34 pulling the north-west corner in keeps the picture still on both axes", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		ed.setSelection(["a"]);
		const nw = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-dir="nw"]') as HTMLElement;
		dragOn(root, nw, [100, 100], [160, 140]);
		await tick();
		expect(el(ed, "a")).toMatchObject({ x: 160, y: 140, w: 300, h: 200 });
		const c = crop(ed, "a") as Rec;
		expect(c.l).toBeCloseTo(60 / 360, 4);
		expect(c.t).toBeCloseTo(40 / 240, 4);
	});

	it("K34 pulling the frame out past the picture leaves a blank margin, and the width and height are free of each other", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		ed.setSelection(["a"]);
		const ne = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-dir="ne"]') as HTMLElement;
		dragOn(root, ne, [460, 100], [580, 100]);
		await tick();
		expect(el(ed, "a")).toMatchObject({ x: 100, y: 100, w: 480, h: 240 });
		expect((crop(ed, "a") as Rec).r as number).toBeCloseTo(-120 / 360, 4);
	});

	it("K34 outside crop mode a corner still scales the picture in proportion", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		const se = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-dir="se"]') as HTMLElement;
		dragOn(root, se, [460, 340], [550, 340]);
		const a = el(ed, "a");
		expect((a.w as number) / (a.h as number)).toBeCloseTo(1.5, 1);
		expect(a.crop).toBeUndefined();
	});

	it("K34 a frame pull is one undo step", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		ed.setSelection(["a"]);
		const se = root.querySelector<HTMLElement>('[data-role="selection-box"] [data-dir="se"]') as HTMLElement;
		dragOn(root, se, [460, 340], [360, 340]);
		key(ed, "Enter");
		await tick();
		key(ed, "z", { ctrlKey: true });
		await tick();
		expect(el(ed, "a")).toMatchObject({ w: 360, h: 240 });
		expect(crop(ed, "a")).toBeUndefined();
	});
});

describe("K34 the picture tab of the panel", () => {
	it("K34 a picture has a Picture tab with Full, Crop and Circular crop, and still opens on the layout tab", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		expect(root.querySelector('[data-role="prop-tab"][aria-selected="true"]')?.getAttribute("data-tab")).toBe("layout");
		const tab = root.querySelector('[data-role="prop-tab"][data-tab="content"]') as HTMLElement;
		expect(tab.textContent).toBe("圖片");
		imageTab(root);
		expect(role(root, "img-crop")).toBeTruthy();
		expect(role(root, "img-crop-full")).toBeTruthy();
		expect(role(root, "img-round")).toBeTruthy();
	});

	it("K34 Full is lit for a picture without a crop, and the Crop button lights once it is cropped", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		imageTab(root);
		expect((role(root, "img-crop-full") as HTMLElement).dataset.on).toBe("true");
		expect((role(root, "img-crop") as HTMLElement).dataset.on).toBeUndefined();
		ed.setSelection(["b"]);
		expect((role(root, "img-crop-full") as HTMLElement).dataset.on).toBeUndefined();
		expect((role(root, "img-crop") as HTMLElement).dataset.on).toBe("true");
	});

	it("K34 the Crop button is lit while cropping an uncropped picture", async () => {
		const { ed, root } = await open();
		await dbl(root, "a");
		imageTab(root);
		expect((role(root, "img-crop") as HTMLElement).dataset.on).toBe("true");
		expect((role(root, "img-crop-full") as HTMLElement).dataset.on).toBe("true");
		expect(ed.layout.props.querySelector('[data-role="crop-hint"]:not([hidden])')).toBeTruthy();
	});

	it("K34 Full clears the crop and the old fit, and sets the frame's height from the picture's own ratio, as one undo step", async () => {
		const { ed, root } = await open();
		ed.setSelection(["b"]);
		imageTab(root);
		click(role(root, "img-crop-full"));
		await tick();
		const b = el(ed, "b");
		expect(b.crop).toBeUndefined();
		expect(b).toMatchObject({ w: 300, h: 200 });
		ed.undo();
		await tick();
		expect(crop(ed, "b")).toEqual({ l: 0.25, t: 0.1, r: 0.25, b: 0.2 });
		expect(el(ed, "b")).toMatchObject({ h: 280 });
	});

	it("K34 Full on a picture without its own size keeps the frame's height", async () => {
		const { ed, root } = await open();
		ed.setSelection(["c"]);
		imageTab(root);
		click(role(root, "img-crop-full"));
		await tick();
		expect(el(ed, "c")).toMatchObject({ w: 200, h: 100 });
	});

	it("K34 Full while cropping also ends the crop mode", async () => {
		const { ed, root } = await open();
		await dbl(root, "b");
		imageTab(root);
		click(role(root, "img-crop-full"));
		await tick();
		expect(cropping(ed)).toBeNull();
		expect(crop(ed, "b")).toBeUndefined();
	});

	it("K34 the Circular crop box sets and removes round, as one undo step, without changing the frame", async () => {
		const { ed, root } = await open();
		ed.setSelection(["a"]);
		imageTab(root);
		const box = role<HTMLInputElement>(root, "img-round") as HTMLInputElement;
		expect(box.checked).toBe(false);
		box.checked = true;
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(el(ed, "a")).toMatchObject({ round: true, w: 360, h: 240 });
		expect(boxOf(root, "a").querySelector(".imgc")?.classList.contains("round")).toBe(true);
		ed.undo();
		await tick();
		expect(el(ed, "a").round).toBeUndefined();
	});

	it("K34 a round picture shows its box ticked and can be made square again", async () => {
		const { ed, root } = await open();
		ed.setSelection(["d"]);
		imageTab(root);
		const box = role<HTMLInputElement>(root, "img-round") as HTMLInputElement;
		expect(box.checked).toBe(true);
		box.checked = false;
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(el(ed, "d").round).toBeUndefined();
	});

	it("K34 the crop controls are in English when the editor is", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const { mount } = await import("../../src/editor/index");
		const { deck } = await import("./crop-helpers");
		const ed = await mount(root, { deck: structuredClone(deck), lang: "en", idPrefix: "t", zoom: 1 });
		ed.setSelection(["a"]);
		click(root.querySelector('[data-role="prop-tab"][data-tab="content"]'));
		expect(root.querySelector('[data-role="prop-tab"][data-tab="content"]')?.textContent).toBe("Image");
		expect(role(root, "img-crop")?.textContent).toBe("Crop…");
		expect(role(root, "img-crop-full")?.textContent).toBe("Fit");
		expect(root.textContent).toContain("Circle crop");
		ed.destroy();
	});
});
