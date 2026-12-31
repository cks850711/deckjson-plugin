/* X27: how large PowerPoint draws the largest circle of a bubble chart. The diameters were measured on screen in PowerPoint
 * for Mac on 2027-01-01, in charts with a plot area of their own; all lengths are in pt. The rule in chart-bubble-size.ts
 * has to give them within 3 % or 1 pt. */
import { describe, expect, it } from "vitest";
import { bubbleScale, bubbleSide, largestAt } from "../../src/core/export/chart-bubble-size";
import type { Rec } from "../../src/core/model/util";

const px = (w: number, h: number): { w: number; h: number } => ({ w: w / 0.75, h: h / 0.75 });
const labels = (points: number): Rec => ({ type: "value", axisLabel: points ? { fontSize: points / 0.75 } : { show: false } });
const chart = (points: number, more: Rec = {}): Rec => ({ xAxis: labels(points), yAxis: labels(points), ...more });
const text = { textStyle: { fontSize: 24 } };
const title = { title: { text: "Title", ...text } };
const below = { legend: { bottom: 5, ...text } };
const near = (got: number, measured: number): void => expect(Math.abs(got - measured), `${String(got)} for ${String(measured)}`).toBeLessThan(Math.max(1, measured * 0.03));

describe("X27 the largest circle as measured in PowerPoint", () => {
	it.each([[10, 4.3], [25, 10.8], [50, 20.1], [75, 28.5], [100, 35.6], [125, 42.1], [150, 48], [200, 58.1], [250, 66.2], [300, 73.5]])("X27 at a scale of %i", (scale, measured) => {
		near(largestAt(scale, bubbleSide(chart(0), px(227, 165))), measured);
	});

	it.each([[300, 300, 66.6], [600, 300, 66.8], [200, 200, 43.7], [150, 200, 32.2], [100, 200, 20.7], [400, 100, 20.5], [250, 90, 18.5], [60, 90, 11.6]])("X27 in a chart of %i x %i", (w, h, measured) => {
		near(largestAt(100, bubbleSide(chart(0), px(w, h))), measured);
	});

	it.each<[string, Rec, number, number, number]>([
		["nothing around the plot area", chart(0), 305, 170, 36.9],
		["a title of 18 pt", chart(0, title), 305, 170, 30],
		["a legend of 18 pt below", chart(0, below), 305, 170, 29],
		["a legend at the right", chart(0, { legend: { right: 5, top: "middle", orient: "vertical", ...text } }), 305, 170, 36.8],
		["axis labels of 9 pt", chart(9), 305, 170, 36.8],
		["axis labels of 18 pt", chart(18), 305, 170, 33.8],
		["axis labels of 18 pt in a chart that is higher than wide", chart(18), 227, 250, 48.4],
		["axis labels, a title and a legend", chart(18, { ...title, ...below }), 305, 170, 33.8],
	])("X27 with %s", (_what, op, w, h, measured) => {
		near(largestAt(100, bubbleSide(op, px(w, h))), measured);
	});
});

describe("X27 the scale for a diameter", () => {
	const size = px(305, 170);
	const scaleOf = (wide: number): { scale: number; lost: string[] } => {
		const lost: string[] = [];
		return { scale: bubbleScale(chart(9), wide / 0.75, size, (code) => void lost.push(code)), lost };
	};

	it("X27 gives that diameter back, but for the scale being a whole number: 1 % from 50 on, 5 % from 10 on", () => {
		for (let wide = 5; wide < 75; wide += 0.7) {
			const { scale, lost } = scaleOf(wide);
			expect(Number.isInteger(scale)).toBe(true);
			expect(lost).toEqual([]);
			expect(Math.abs(largestAt(scale, bubbleSide(chart(9), size)) / wide - 1)).toBeLessThan(scale >= 50 ? 0.01 : 0.05);
		}
	});

	it("X27 ends at 1 and 300, and what is beyond is reported", () => {
		const most = (bubbleSide(chart(9), size) * 9) / 19;
		expect(scaleOf(most)).toEqual({ scale: 300, lost: [] });
		for (const wide of [most + 1, 159.6, 500]) expect(scaleOf(wide)).toEqual({ scale: 300, lost: ["symbolSize"] });
		expect(scaleOf(0.1)).toEqual({ scale: 1, lost: ["symbolSize"] });
	});
});
