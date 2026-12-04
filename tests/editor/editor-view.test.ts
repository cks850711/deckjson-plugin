// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, enter, fireResize, observers, open, outerOf, press, px, role, sizeArea, slideOf, tick, zoomInput } from "./view-helpers";

cleanUp();

const ev = (type: string, [x, y]: [number, number], pointerId = 1) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId });
const wheel = (target: Element, deltaY: number, init: WheelEventInit = {}) => {
	const e = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY, ...init });
	/* the test DOM's WheelEvent leaves the modifier keys out of its init */
	Object.defineProperty(e, "ctrlKey", { value: !!init.ctrlKey });
	target.dispatchEvent(e);
	return e;
};

describe("K30 the zoom box in the floating bar", () => {
	it("K30 the bar has a zoom box, a fit width and a fit height button next to the slide", async () => {
		const { root } = await open();
		expect(zoomInput(root)).not.toBeNull();
		expect(zoomInput(root).type).toBe("number");
		expect(role(root, "fit-width")).not.toBeNull();
		expect(role(root, "fit-height")).not.toBeNull();
		expect(role(root, "stage-scroll")).not.toBeNull();
	});
	it("K30 the zoom box starts at the zoom the editor was mounted with", async () => {
		expect(zoomInput((await open()).root).value).toBe("100");
		expect(zoomInput((await open({ zoom: 0.5 })).root).value).toBe("50");
	});
	it("K30 typing 50 draws the slide at half size", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "50");
		expect(ed.zoom).toBe(0.5);
		expect(slideOf(root).style.transform).toBe("scale(0.5)");
		expect(zoomInput(root).value).toBe("50");
	});
	it("K30 typing 200 doubles it", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "200");
		expect(ed.zoom).toBe(2);
		expect(slideOf(root).style.transform).toBe("scale(2)");
	});
	it("K30 more than 300 stops at 300 and less than 10 stops at 10, and the box shows the limit", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "400");
		expect(ed.zoom).toBe(3);
		expect(zoomInput(root).value).toBe("300");
		await enter(root, "zoom-input", "5");
		expect(ed.zoom).toBe(0.1);
		expect(zoomInput(root).value).toBe("10");
	});
	it("K30 a fraction is rounded to a whole percent and the box shows the whole percent", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "66.6");
		expect(ed.zoom).toBe(0.67);
		expect(zoomInput(root).value).toBe("67");
	});
	it("K30 something that is not a number puts the old zoom back in the box", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "50");
		await enter(root, "zoom-input", "");
		expect(ed.zoom).toBe(0.5);
		expect(zoomInput(root).value).toBe("50");
	});
	it("K30 the slide's box follows the zoom, so the scroll area is as large as the zoomed slide", async () => {
		const { root, ed } = await open();
		await enter(root, "zoom-input", "50");
		expect(px(outerOf(ed).style.width)).toBeGreaterThanOrEqual(640);
		expect(px(outerOf(ed).style.height)).toBeGreaterThanOrEqual(360);
	});
	it("K30 changing the page or the selection leaves the zoom alone", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "50");
		ed.setSelection(["t1"]);
		ed.openPage("p2");
		await tick();
		expect(ed.zoom).toBe(0.5);
		expect(zoomInput(root).value).toBe("50");
	});
	it("K30 zooming is a view setting: it does not change the deck or add an undo step", async () => {
		const { ed, root } = await open();
		const before = JSON.stringify(ed.debugState().deck);
		await enter(root, "zoom-input", "50");
		ed.undo();
		await tick();
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
		expect(ed.zoom).toBe(0.5);
	});
	it("K30 a drag after zooming moves the element by the screen distance divided by the zoom", async () => {
		const { ed, root } = await open();
		await enter(root, "zoom-input", "50");
		const t1 = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === "t1") as HTMLElement;
		t1.dispatchEvent(ev("pointerdown", [150, 100]));
		t1.dispatchEvent(ev("pointermove", [170, 100]));
		expect(ed.elements().find((e) => e.id === "t1")?.x).toBe(140);
	});
});

describe("K30 fit width and fit height", () => {
	it("K30 fit width leaves 16 pixels on each side: floor((width - 32) / slide width * 100)", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		expect(ed.zoom).toBe(0.75);
		expect(zoomInput(root).value).toBe("75");
	});
	it("K30 fit height leaves 16 pixels above and below: floor((height - 32) / slide height * 100)", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-height");
		expect(ed.zoom).toBe(0.92);
	});
	it("K30 fitting from a small or a large zoom gives the same result", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await enter(root, "zoom-input", "30");
		await press(root, "fit-width");
		expect(ed.zoom).toBe(0.75);
		await enter(root, "zoom-input", "300");
		await press(root, "fit-height");
		expect(ed.zoom).toBe(0.92);
	});
	it("K30 pressing fit width twice, or fit width after fit height, replaces the zoom each time", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		await press(root, "fit-width");
		expect(ed.zoom).toBe(0.75);
		await press(root, "fit-height");
		expect(ed.zoom).toBe(0.92);
		await press(root, "fit-width");
		expect(ed.zoom).toBe(0.75);
	});
	it("K30 the fit is kept to the zoom limits", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 4000, h: 700 });
		await press(root, "fit-width");
		expect(ed.zoom).toBe(3);
	});
	it("K30 an area too small to fit anything (under 200 wide, under 160 high) is left alone, as the reference does", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 150, h: 700 });
		await press(root, "fit-width");
		expect(ed.zoom).toBe(1);
		sizeArea(ed, { w: 1000, h: 100 });
		await press(root, "fit-height");
		expect(ed.zoom).toBe(1);
	});
	it("K30 a slide smaller than the area is centred by margins on both axes", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		/* 75 percent: 960 by 540 in a 1000 by 700 area */
		expect(slideOf(root).style.marginLeft).toBe("20px");
		expect(slideOf(root).style.marginTop).toBe("80px");
		expect(px(outerOf(ed).style.width)).toBe(1000);
		expect(px(outerOf(ed).style.height)).toBe(700);
		expect(ed.layout.scroll.scrollLeft).toBe(0);
		expect(ed.layout.scroll.scrollTop).toBe(0);
	});
	it("K30 a slide larger than the area on one axis is centred there by scrolling half of what does not fit", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 600, h: 900 });
		await press(root, "fit-height");
		/* floor(868 / 720 * 100) = 120 percent: 1536 by 864; 16 pixel margins; outer 1568 wide */
		expect(ed.zoom).toBe(1.2);
		expect(slideOf(root).style.marginLeft).toBe("16px");
		expect(px(outerOf(ed).style.width)).toBeCloseTo(1568, 3);
		expect(ed.layout.scroll.scrollLeft).toBeCloseTo((1568 - 600) / 2, 3);
	});
	it("K30 a scroll bar that appears because of the fit changes the area, and the fit is worked out again", async () => {
		const { ed, root } = await open();
		/* a horizontal scroll bar takes 15 pixels of height while the slide, with its margins, is wider than the area */
		sizeArea(ed, { w: 1000, h: () => 700 - (ed.zoom * 1280 + 32 > 1000 ? 15 : 0) });
		await enter(root, "zoom-input", "50");
		/* 92 percent (1177.6 wide) would bring the bar, which leaves 685: 90 percent, with the bar still there */
		await press(root, "fit-height");
		expect(ed.zoom).toBe(0.9);
	});
	it("K30 fitting keeps the page, the selection and the deck", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		ed.setSelection(["t1"]);
		const before = JSON.stringify(ed.debugState().deck);
		await press(root, "fit-width");
		expect(ed.debugState().selection).toEqual(["t1"]);
		expect(ed.debugState().page).toBe("p1");
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
	});
});

describe("K30 the view follows the window after a fit (not in the reference)", () => {
	it("K30 the editor watches its own scroll area with a ResizeObserver and stops when it is destroyed", async () => {
		const { ed } = await open();
		const mine = observers().filter((o) => o.target === ed.layout.scroll);
		expect(mine).toHaveLength(1);
		ed.destroy();
		expect(mine[0]?.gone).toBe(true);
	});
	it("K30 after fit width a narrower area gives a smaller zoom and a wider one a larger zoom, centred again", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		area.w = 800;
		fireResize();
		expect(ed.zoom).toBe(0.6);
		expect(zoomInput(root).value).toBe("60");
		expect(slideOf(root).style.marginLeft).toBe("16px");
		area.w = 1400;
		fireResize();
		/* floor(1368 / 1280 * 100) = 106 percent: 1356.8 pixels of slide, (1400 - 1356.8) / 2 on each side */
		expect(ed.zoom).toBe(1.06);
		expect(px(slideOf(root).style.marginLeft)).toBeCloseTo(21.6, 3);
	});
	it("K30 after fit height a shorter area gives a smaller zoom", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-height");
		area.h = 500;
		fireResize();
		expect(ed.zoom).toBe(0.65);
	});
	it("K30 after fit width a new height only moves the slide, the zoom stays", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		area.h = 900;
		fireResize();
		expect(ed.zoom).toBe(0.75);
		expect(slideOf(root).style.marginTop).toBe("180px");
	});
	it("K30 typing a zoom ends the following: the next resize leaves the zoom alone", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		await enter(root, "zoom-input", "80");
		area.w = 800;
		fireResize();
		expect(ed.zoom).toBe(0.8);
	});
	it("K30 zooming with the wheel ends the following", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		wheel(slideOf(root), -100, { ctrlKey: true });
		const z = ed.zoom;
		area.w = 800;
		fireResize();
		expect(ed.zoom).toBe(z);
	});
	it("K30 pressing fit again after a manual zoom follows the window again", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		await enter(root, "zoom-input", "80");
		await press(root, "fit-height");
		area.h = 500;
		fireResize();
		expect(ed.zoom).toBe(0.65);
	});
	it("K30 pressing fit height after fit width switches what is followed", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		await press(root, "fit-height");
		area.w = 800;
		fireResize();
		expect(ed.zoom).toBe(0.92);
	});
	it("K30 a manual zoom keeps a small slide centred when the window changes", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await enter(root, "zoom-input", "50");
		expect(slideOf(root).style.marginLeft).toBe("180px");
		area.w = 1400;
		fireResize();
		expect(ed.zoom).toBe(0.5);
		expect(slideOf(root).style.marginLeft).toBe("380px");
	});
	it("K30 an editor that was never zoomed or fitted does not move when the window changes", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		fireResize();
		expect(ed.zoom).toBe(1);
		expect(slideOf(root).style.marginLeft).toBe("");
	});
	it("K30 a resize that leaves the area's size as it was does nothing (no loop with the scroll bars it causes)", async () => {
		const { ed, root } = await open();
		sizeArea(ed, { w: 1000, h: 700 });
		await press(root, "fit-width");
		const before = slideOf(root).style.cssText;
		fireResize();
		fireResize();
		expect(slideOf(root).style.cssText).toBe(before);
		expect(ed.zoom).toBe(0.75);
	});
	it("K30 an area that has shrunk to nothing (a tab in the background) does not change the zoom", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		area.w = 0;
		area.h = 0;
		fireResize();
		expect(ed.zoom).toBe(0.75);
	});
	it("K30 a resize after the editor was destroyed does nothing", async () => {
		const { ed, root } = await open();
		const area = { w: 1000, h: 700 };
		sizeArea(ed, area);
		await press(root, "fit-width");
		ed.destroy();
		area.w = 800;
		expect(() => fireResize()).not.toThrow();
		expect(ed.zoom).toBe(0.75);
		expect(root.children).toHaveLength(0);
	});
});

describe("K30 zooming with Ctrl and the wheel (not in the reference)", () => {
	it("K30 Ctrl and the wheel up zooms in, and the page does not scroll", async () => {
		const { ed, root } = await open();
		const e = wheel(slideOf(root), -100, { ctrlKey: true });
		expect(ed.zoom).toBeGreaterThan(1);
		expect(e.defaultPrevented).toBe(true);
		expect(Number(zoomInput(root).value)).toBe(Math.round(ed.zoom * 100));
	});
	it("K30 Ctrl and the wheel down zooms out", async () => {
		const { ed, root } = await open();
		wheel(slideOf(root), 100, { ctrlKey: true });
		expect(ed.zoom).toBeLessThan(1);
	});
	it("K30 a trackpad pinch (a wheel event with Ctrl and a small step) zooms by a small step and adds up", async () => {
		const { ed, root } = await open();
		for (let i = 0; i < 20; i++) wheel(slideOf(root), -2, { ctrlKey: true });
		expect(ed.zoom).toBeGreaterThan(1.05);
		expect(ed.zoom).toBeLessThan(1.15);
	});
	it("K30 the wheel without Ctrl is left to the scroll area", async () => {
		const { ed, root } = await open();
		const e = wheel(slideOf(root), -100);
		expect(ed.zoom).toBe(1);
		expect(e.defaultPrevented).toBe(false);
	});
	it("K30 the zoom stays within 10 and 300 percent", async () => {
		const { ed, root } = await open();
		for (let i = 0; i < 40; i++) wheel(slideOf(root), -100, { ctrlKey: true });
		expect(ed.zoom).toBe(3);
		for (let i = 0; i < 80; i++) wheel(slideOf(root), 100, { ctrlKey: true });
		expect(ed.zoom).toBe(0.1);
	});
	it("K30 the wheel works over the grey area around the slide too", async () => {
		const { ed } = await open();
		const e = wheel(ed.layout.scroll, -100, { ctrlKey: true });
		expect(ed.zoom).toBeGreaterThan(1);
		expect(e.defaultPrevented).toBe(true);
	});
	it("K30 a wheel zoom is not a deck change", async () => {
		const { ed, root } = await open();
		const before = JSON.stringify(ed.debugState().deck);
		wheel(slideOf(root), -100, { ctrlKey: true });
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
	});
});
