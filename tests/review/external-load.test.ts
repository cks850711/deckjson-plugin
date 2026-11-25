// @vitest-environment happy-dom
// Reviewer probe: does drawing a foreign deck make the page request a non-data: URL?
// Every src assignment on <img>/Image is recorded; non-data: values are NOT passed on (no network).
// Copied from the stage 1 review; changed only for lint: a type assertion on the getter's return,
// and two unused lines that saved Element.prototype.setAttribute removed. No assertion changed.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderPage } from "../../src/core/render";
import { installFakeCanvas, mount } from "../core/render-dom";

installFakeCanvas();
const seen: string[] = [];
const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
beforeEach(() => {
	seen.length = 0;
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get() { return (desc?.get?.call(this) as string | undefined) ?? ""; },
		set(v: string) { seen.push(String(v)); if (String(v).startsWith("data:")) desc?.set?.call(this, v); },
	});
});
afterEach(() => { if (desc) Object.defineProperty(HTMLImageElement.prototype, "src", desc); });

const URL = "https://tracker.example.invalid/p.png?who=me";
const deck = (page: Record<string, unknown>, elements: Record<string, unknown>[] = []) => ({
	format: "deckjson", version: 1, pages: [{ id: "p1", ...page, elements }],
});
const opts = { idPrefix: "x", math: () => () => undefined };

describe("review: external loads", () => {
	it("page bgImage with a web address is not requested", async () => {
		await renderPage(deck({ bgImage: URL }), 0, mount(), opts);
		expect(seen.filter((s) => !s.startsWith("data:"))).toEqual([]);
	});
	it("image element dataUrl with a web address is not requested", async () => {
		await renderPage(deck({}, [{ id: "i1", type: "image", x: 0, y: 0, w: 50, h: 50, dataUrl: URL }]), 0, mount(), opts);
		expect(seen.filter((s) => !s.startsWith("data:"))).toEqual([]);
	});
	it("video cover with a web address is not requested (control: should pass)", async () => {
		await renderPage(deck({}, [{ id: "v1", type: "video", x: 0, y: 0, w: 50, h: 50, cover: URL }]), 0, mount(), opts);
		expect(seen.filter((s) => !s.startsWith("data:"))).toEqual([]);
	});
});

describe("review: chart external loads (known gap in the plugin gap list)", () => {
	it("chart option image symbol / graphic image / pattern are not requested", async () => {
		const option = {
			xAxis: { type: "value" }, yAxis: { type: "value" },
			graphic: [{ type: "image", style: { image: URL + "&g", width: 10, height: 10 } }],
			backgroundColor: { image: URL + "&bg", repeat: "repeat" },
			series: [{ type: "scatter", symbol: "image://" + URL + "&sym", data: [[1, 1]] }],
		};
		await renderPage(deck({}, [{ id: "c1", type: "chart", x: 0, y: 0, w: 300, h: 200, option }]), 0, mount(), opts);
		expect(seen.filter((s) => !s.startsWith("data:"))).toEqual([]);
	}, 15000);
});
