import { describe, expect, it } from "vitest";
import { clampPage } from "../../src/core/page";

describe("clampPage", () => {
	it("S0-01 keeps a page inside the deck", () => {
		expect(clampPage(2, 5)).toBe(2);
		expect(clampPage(0, 5)).toBe(1);
		expect(clampPage(9, 5)).toBe(5);
		expect(clampPage(2.7, 5)).toBe(2);
	});

	it("S0-02 returns 0 for a deck without pages", () => {
		expect(clampPage(1, 0)).toBe(0);
	});

	it("S0-03 falls back to the first page for a non-number", () => {
		expect(clampPage(Number.NaN, 3)).toBe(1);
	});
});
