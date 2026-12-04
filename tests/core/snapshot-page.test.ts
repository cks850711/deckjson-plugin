// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotPage } from "../../src/core/export/snapshot";
import { normalizeDeck } from "../../src/core/model/normalize";
import { behavior, calls, resetFake } from "../editor/snapshot-fake";
import { installFakeCanvas } from "./render-dom";

vi.mock("../../src/core/render/raster", async (importOriginal) => {
	const real = await importOriginal<typeof import("../../src/core/render/raster")>();
	const { fakeRasterize } = await import("../editor/snapshot-fake");
	return { ...real, rasterizeSvg: fakeRasterize };
});

installFakeCanvas();
beforeEach(resetFake);
afterEach(() => {
	document.body.replaceChildren();
});

const text = (id: string, s: string) => ({ id, type: "text", x: 10, y: 10, w: 300, h: 50, paras: [{ runs: [{ text: s }] }] });
const deck = (extra: object = {}) =>
	normalizeDeck({
		format: "deckjson",
		version: 1,
		lang: "zh-TW",
		pages: [
			{ id: "p1", bg: "E7F5FF", elements: [text("a", "first page")] },
			{ id: "p2", bg: "FFF3BF", skip: true, elements: [text("b", "second page")] },
			{ id: "p3", elements: [] },
		],
		...extra,
	}).deck;

describe("K40 one page drawn as a picture", () => {
	it("K40 the page asked for is drawn, not the first one, and its picture comes back as a file", async () => {
		const blob = await snapshotPage(deck(), 1, document, { idPrefix: "s", format: "png", scale: 2 });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.svg).toContain("second page");
		expect(calls[0]?.svg).not.toContain("first page");
		expect(blob.type).toBe("image/png");
	});

	it("K40 the picture is as big as the stage times the resolution, for each resolution", async () => {
		for (const scale of [1, 2, 3]) await snapshotPage(deck({ stage: { w: 960, h: 540 } }), 0, document, { idPrefix: "s", format: "png", scale });
		expect(calls.map((c) => [c.w, c.h])).toEqual([[960, 540], [1920, 1080], [2880, 1620]]);
	});

	it("K40 a JPEG gets the page colour to lie on, because it has no see-through", async () => {
		await snapshotPage(deck(), 0, document, { idPrefix: "s", format: "jpeg", scale: 1 });
		await snapshotPage(deck(), 2, document, { idPrefix: "s", format: "jpeg", scale: 1 });
		expect(calls.map((c) => [c.format, c.bg])).toEqual([["jpeg", "E7F5FF"], ["jpeg", "FFFFFF"]]);
	});

	it("K40 a page that is not shown in the show is drawn like any other", async () => {
		await snapshotPage(deck(), 1, document, { idPrefix: "s", format: "png", scale: 1 });
		expect(calls[0]?.svg).toContain("second page");
	});

	it("K40 nothing stays behind in the document, also when the picture cannot be made", async () => {
		await snapshotPage(deck(), 0, document, { idPrefix: "s", format: "png", scale: 1 });
		expect(document.body.children).toHaveLength(0);
		behavior.fail = new Error("no canvas");
		await expect(snapshotPage(deck(), 0, document, { idPrefix: "s", format: "png", scale: 1 })).rejects.toThrow("no canvas");
		expect(document.body.children).toHaveLength(0);
	});

	it("K40 a page that does not exist is refused", async () => {
		await expect(snapshotPage(deck(), 7, document, { idPrefix: "s", format: "png", scale: 1 })).rejects.toThrow();
		expect(calls).toHaveLength(0);
	});

	it("K40 the deck is not changed by drawing it", async () => {
		const d = deck();
		const before = JSON.stringify(d);
		await snapshotPage(d, 0, document, { idPrefix: "s", format: "png", scale: 2 });
		expect(JSON.stringify(d)).toBe(before);
	});
});
