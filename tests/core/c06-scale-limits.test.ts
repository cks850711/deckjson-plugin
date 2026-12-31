/* C06: the scale of a new radar chart is found, or given up, also for numbers at the limits of what a number can be. */
import { expect, it } from "vitest";
import { niceScale } from "../../src/core/model/chart-radar";

it.each([[[1.7e308]], [[5e-324]], [[-1.7e308, 1.7e308]], [[-5e-324]], [[Number.MAX_VALUE, Number.MIN_VALUE]]])("C06 %j", (numbers) => {
	const { min, max } = niceScale(numbers);
	expect([min, max].every(Number.isFinite)).toBe(true);
	expect(max).toBeGreaterThan(min);
	expect(max).toBeGreaterThanOrEqual(Math.max(...numbers));
	expect(min).toBeLessThanOrEqual(Math.min(...numbers));
});

it("C06 from very small to very large the scale is still a round one", () => {
	for (let p = -300; p <= 300; p += 7) {
		const { min, max } = niceScale([Number(`3.7e${String(p)}`)]);
		expect([min, max]).toEqual([0, p >= 0 && p < 1 ? 5 : Number(`4e${String(p)}`)]);
	}
});
