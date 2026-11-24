import { describe, expect, it } from "vitest";
import { PageIndicator, type TextTarget } from "../../src/editor/page-indicator";

describe("PageIndicator", () => {
	it("S0-04 writes the clamped page to its own target", () => {
		const target: TextTarget = { textContent: "" };
		new PageIndicator(target).show(7, 3);
		expect(target.textContent).toBe("3 / 3");
	});
});
