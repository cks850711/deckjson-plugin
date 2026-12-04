import { describe, expect, it } from "vitest";
import { centerScroll, fitPercent, roundZoom, stageMargin, wheelZoom, ZOOM_MAX, ZOOM_MIN } from "../../src/core/model/view";

describe("K30 the zoom a person types", () => {
	it("K30 is a whole percent between 10 and 300", () => {
		expect(ZOOM_MIN).toBe(10);
		expect(ZOOM_MAX).toBe(300);
		expect(roundZoom(50)).toBe(50);
		expect(roundZoom(5)).toBe(10);
		expect(roundZoom(400)).toBe(300);
	});
	it("K30 a fraction is rounded to the nearest whole percent", () => {
		expect(roundZoom(66.6)).toBe(67);
		expect(roundZoom(66.4)).toBe(66);
	});
	it("K30 something that is not a number is refused", () => {
		expect(roundZoom(Number.NaN)).toBeNull();
		expect(roundZoom(Number.POSITIVE_INFINITY)).toBeNull();
	});
});

describe("K30 fitting the slide to the view", () => {
	it("K30 leaves 16 pixels on each side and rounds down", () => {
		expect(fitPercent(1632, 1280)).toBe(125);
		expect(fitPercent(1630, 1280)).toBe(124);
		expect(fitPercent(1228, 720)).toBe(166);
	});
	it("K30 a view smaller than the margins gives zero or less, which the zoom limits then raise to 10", () => {
		expect(roundZoom(fitPercent(20, 1280))).toBe(10);
	});
});

describe("K30 where the slide sits in the scroll area", () => {
	it("K30 a slide smaller than the view is centred by margins that are at least 16", () => {
		expect(stageMargin(1000, 600)).toBe(200);
		expect(stageMargin(1000, 990)).toBe(16);
		expect(stageMargin(1000, 2000)).toBe(16);
	});
	it("K30 a slide larger than the view is centred by scrolling half of what does not fit", () => {
		expect(centerScroll(2032, 1000)).toBe(516);
		expect(centerScroll(900, 1000)).toBe(0);
	});
});

describe("K30 zooming with the wheel", () => {
	it("K30 turning the wheel up zooms in and down zooms out", () => {
		expect(wheelZoom(100, -100)).toBeGreaterThan(100);
		expect(wheelZoom(100, 100)).toBeLessThan(100);
	});
	it("K30 a small pinch changes the zoom a little, without being rounded away", () => {
		const z = wheelZoom(100, -2);
		expect(z).toBeGreaterThan(100);
		expect(z).toBeLessThan(101);
	});
	it("K30 never leaves the limits", () => {
		expect(wheelZoom(299, -1000)).toBe(300);
		expect(wheelZoom(11, 1000)).toBe(10);
	});
	it("K30 no turn means no change", () => {
		expect(wheelZoom(137, 0)).toBe(137);
	});
});
