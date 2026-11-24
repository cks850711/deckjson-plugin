import { describe, expect, it } from "vitest";
import { NotImplementedError, renderPage } from "../../src/core/index";

describe("renderPage", () => {
	it("S0-05 reports NotImplementedError until rendering is ported", async () => {
		// Node has no DOM; the stub must reject before it touches `host`.
		const host = {} as HTMLElement;
		await expect(renderPage({ pages: [] }, 0, host, { idPrefix: "t" })).rejects.toBeInstanceOf(NotImplementedError);
		await expect(renderPage({ pages: [] }, 0, host, { idPrefix: "t" })).rejects.toHaveProperty("name", "NotImplementedError");
	});
});
