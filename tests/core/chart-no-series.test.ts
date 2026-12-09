// @vitest-environment happy-dom
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { normalizeDeck } from "../../src/core/model/normalize";
import { byId, deckOf, draw, installFakeCanvas } from "./render-dom";

installFakeCanvas();

// R04: an option with no series key is left as it is by normalization (as in the reference), so the
// readers must cope with it: drawing, the native-chart check and the export.
const bare = { id: "c1", type: "chart", x: 10, y: 60, w: 400, h: 300, option: { animation: false, title: { text: "No data" } } };

describe("R04 a chart whose option has no series", () => {
	it("R04 normalization adds no series key and the chart draws with the other elements", async () => {
		const deck = deckOf([{ id: "t1", type: "text", x: 0, y: 0, w: 200, h: 40, text: "hello" }, structuredClone(bare)]);
		const norm = normalizeDeck(deck).deck as unknown as { pages: { elements: { option?: object }[] }[] };
		expect("series" in (norm.pages[0]?.elements[1]?.option ?? {})).toBe(false);
		const { host, result } = await draw(deck, { idPrefix: "r" });
		expect(result.problems).toEqual([]);
		expect(byId(host, "t1")?.textContent).toBe("hello");
		expect(byId(host, "c1")?.querySelector("canvas")).not.toBeNull();
	});

	it("R04 it exports, as an image even with the native flag set", async () => {
		const deck = deckOf([{ ...structuredClone(bare), native: true }]);
		const r = await exportPptx(deck, { doc: document, lang: "en" });
		const zip = await JSZip.loadAsync(r.bytes);
		const slide = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		expect(slide).toContain("<p:pic>");
		expect(slide).not.toContain("<p:graphicFrame>");
	});
});
