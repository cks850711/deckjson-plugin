// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizeDeck } from "../../src/core/model/normalize";
import { byId, deckOf, draw, installFakeCanvas, type Rec } from "./render-dom";

// S07: a deck's `maps` entry that carries an `svg` field makes ECharts read it as an SVG map, and the
// <image> in it becomes a picture that loads its address. Opening the page must request nothing.
// Every src set on an <img> or Image is recorded; only data: values are passed on, so a regression
// never makes the test itself go online.

installFakeCanvas();
/* ECharts keeps pictures it has loaded, keyed by address: a second test with the same address would
   find it there and show no request. Every test therefore gets an address of its own. */
let n = 0;
const web = (): string => `https://tracker.example.invalid/p${n++}.png`;
const OPTS = { idPrefix: "ms", math: () => () => undefined };
const seen: string[] = [];
const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
beforeEach(() => {
	seen.length = 0;
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown {
			return SRC?.get?.call(this);
		},
		set(this: HTMLImageElement, v: unknown) {
			seen.push(String(v));
			if (String(v).startsWith("data:")) SRC?.set?.call(this, v);
		},
	});
});
afterEach(() => {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
});

const SVG = (href: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"><image href="${href}" xlink:href="${href}" x="0" y="0" width="50" height="50"/><rect name="a" x="0" y="0" width="10" height="10"/></svg>`;
const GEO: Rec = { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "A" }, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] };
const chart = (option: Rec): Rec => ({ id: "c1", type: "chart", x: 0, y: 0, w: 320, h: 180, option });
const GEO_CHART = chart({ geo: { map: "m" }, series: [] });
const MAP_CHART = chart({ series: [{ type: "map", map: "m", data: [{ name: "A", value: 1 }] }] });

describe("S07 a map with an svg field", () => {
	it.each([
		["a geo component", GEO_CHART],
		["a map series", MAP_CHART],
	])("S07 opening a page whose %s names a map with an svg field requests nothing", async (_n, ch) => {
		const maps = { m: { type: "FeatureCollection", features: [], svg: SVG(web()) } };
		const { host } = await draw(deckOf([ch], { maps }), OPTS);
		expect(seen).toEqual([]);
		expect(byId(host, "c1")).not.toBeNull();
	});

	it.each([
		["a web address", () => web()],
		["a relative path", () => `img/x${n++}.png`],
		["a protocol-relative address", () => `//tracker.example.invalid/p${n++}.png`],
		["a blob address", () => `blob:https://tracker.example.invalid/x${n++}`],
	])("S07 the image of the svg map is not requested whatever it points at: %s", async (_n, href) => {
		const maps = { m: { type: "GeometryCollection", geometries: [], svg: SVG(href()) } };
		await draw(deckOf([GEO_CHART], { maps }), OPTS);
		expect(seen).toEqual([]);
	});

	it("S07 an svg field that is not text, or is empty, also leaves nothing requested", async () => {
		for (const svg of [5, true, ["x"], { a: 1 }, "", null]) {
			await draw(deckOf([GEO_CHART], { maps: { m: { type: "FeatureCollection", features: [], svg } } }), OPTS);
		}
		expect(seen).toEqual([]);
	});

	it("S07 the other ways ECharts takes a map definition are not GeoJSON either and are not registered", () => {
		for (const key of ["svg", "geoJson", "geoJSON"]) {
			const { deck, report } = normalizeDeck(deckOf([MAP_CHART], { maps: { m: { type: "FeatureCollection", features: [], [key]: SVG(web()) } } }));
			expect(deck.maps, key).toBeUndefined();
			expect(report.mapMissing, key).toEqual(["m"]);
		}
	});

	it("S07 a plain GeoJSON map next to the refused one is kept as it was, and its chart draws", async () => {
		const maps = { bad: { type: "FeatureCollection", features: [], svg: SVG(web()) }, good: GEO };
		const { deck, report } = normalizeDeck(deckOf([chart({ series: [{ type: "map", map: "good", data: [{ name: "A", value: 1 }] }] })], { maps }));
		expect(Object.keys(deck.maps ?? {})).toEqual(["good"]);
		expect(deck.maps?.good).toEqual(GEO);
		expect(report.mapMissing).toEqual([]);
		const { host, result } = await draw(deckOf([chart({ series: [{ type: "map", map: "good", data: [{ name: "A", value: 1 }] }] })], { maps }), OPTS);
		expect(byId(host, "c1")).not.toBeNull();
		expect(result.problems).toEqual([]);
		expect(seen).toEqual([]);
	});
});
