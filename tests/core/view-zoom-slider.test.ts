import { describe, expect, it } from "vitest";
import { SLIDER_MAX, sliderToZoom, snapSlider, stepZoom, ZOOM_MAX, ZOOM_MIN, zoomToSlider } from "../../src/core/model/view";

/* K49: the zoom slider under the canvas. 100% is in its middle, the smallest zoom at the left end and the
 * largest at the right end; each half is logarithmic, so equal moves change the zoom by equal ratios. */

const MID = SLIDER_MAX / 2;

describe("K49 the slider's scale", () => {
	it("K49 the ends are the smallest and the largest zoom and the middle is 100%", () => {
		expect(sliderToZoom(0)).toBeCloseTo(ZOOM_MIN, 9);
		expect(sliderToZoom(MID)).toBe(100);
		expect(sliderToZoom(SLIDER_MAX)).toBeCloseTo(ZOOM_MAX, 9);
		expect(zoomToSlider(ZOOM_MIN)).toBeCloseTo(0, 9);
		expect(zoomToSlider(100)).toBe(MID);
		expect(zoomToSlider(ZOOM_MAX)).toBeCloseTo(SLIDER_MAX, 9);
	});

	it("K49 every whole percent in range comes back from its place on the slider", () => {
		for (let pct = ZOOM_MIN; pct <= ZOOM_MAX; pct++) expect(Math.round(sliderToZoom(zoomToSlider(pct)))).toBe(pct);
	});

	it("K49 moving right always zooms in", () => {
		for (let pos = 1; pos <= SLIDER_MAX; pos++) expect(sliderToZoom(pos)).toBeGreaterThan(sliderToZoom(pos - 1));
	});

	it("K49 equal moves on one side change the zoom by equal ratios", () => {
		expect(sliderToZoom(MID / 2)).toBeCloseTo(Math.sqrt(ZOOM_MIN * 100), 9);
		expect(sliderToZoom(MID * 1.5)).toBeCloseTo(Math.sqrt(100 * ZOOM_MAX), 9);
	});

	it("K49 a place outside the slider is its nearer end", () => {
		expect(sliderToZoom(-20)).toBeCloseTo(ZOOM_MIN, 9);
		expect(sliderToZoom(SLIDER_MAX + 20)).toBeCloseTo(ZOOM_MAX, 9);
		expect(zoomToSlider(1)).toBe(0);
		expect(zoomToSlider(1000)).toBe(SLIDER_MAX);
	});

	it("K49 a drag close to the middle catches on 100%, one further off does not", () => {
		for (const near of [MID - 5, MID - 1, MID, MID + 1, MID + 5]) expect(snapSlider(near)).toBe(MID);
		for (const off of [0, MID - 6, MID + 6, SLIDER_MAX]) expect(snapSlider(off)).toBe(off);
	});

	it("K49 an arrow key goes to the next multiple of five percent, through 100%", () => {
		expect(stepZoom(100, 1)).toBe(105);
		expect(stepZoom(100, -1)).toBe(95);
		expect(stepZoom(78, 1)).toBe(80);
		expect(stepZoom(78, -1)).toBe(75);
		expect(stepZoom(99.6, 1)).toBe(105); // the box already says 100
		expect(stepZoom(99.4, 1)).toBe(100);
		expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
		expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
	});
});
