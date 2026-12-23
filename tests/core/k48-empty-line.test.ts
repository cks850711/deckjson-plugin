// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { byId, deckOf, draw, type Rec } from "./render-dom";

/* K48: an empty line at rest is as tall as it is while edited, i.e. its own size times the box's line
 * spacing, which is also the exact spacing the export writes for it. renderPage() draws the slide,
 * the thumbnails and the note embeds. happy-dom has no layout, so these read the inline line height:
 * without one an empty paragraph is as tall as the slide's own 14 px line. */

afterEach(() => {
	document.body.replaceChildren();
});

const px = (pt: number) => (pt * 96) / 72;
const run = (text: string, sizePt?: number): Rec => ({ text, ...(sizePt === undefined ? {} : { sizePt }) });
const para = (...runs: Rec[]): Rec => ({ align: "left", runs });
const box = (paras: Rec[], extra: Rec = {}): Rec => ({ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 200, paras, ...extra });

async function lines(element: Rec): Promise<HTMLElement[]> {
	const { host } = await draw(deckOf([element]), { idPrefix: "k48" });
	return Array.from((byId(host, String(element.id)) as HTMLElement).querySelectorAll<HTMLElement>("[data-p]"));
}
const heightOf = (d: HTMLElement | undefined) => parseFloat(d?.style.lineHeight || "NaN");

describe("K48 the height of an empty line at rest", () => {
	it("K48 an empty paragraph between two 28 pt lines is a 28 pt line", async () => {
		const got = await lines(box([para(run("one", 28)), para(run("", 28)), para(run("three", 28))]));
		expect(heightOf(got[1])).toBeCloseTo(px(28) * 1.2, 3);
	});

	it("K48 it follows the box's line spacing", async () => {
		const got = await lines(box([para(run("", 28))], { lineSpacing: 1.5 }));
		expect(heightOf(got[0])).toBeCloseTo(px(28) * 1.5, 3);
	});

	it("K48 a small size gives a small line, and a paragraph without a size is an 18 pt one", async () => {
		const got = await lines(box([para(run("", 8)), para(run("")), para()]));
		expect(heightOf(got[0])).toBeCloseTo(px(8) * 1.2, 3);
		expect(heightOf(got[1])).toBeCloseTo(px(18) * 1.2, 3);
		expect(heightOf(got[2])).toBeCloseTo(px(18) * 1.2, 3);
	});

	it("K48 the text of a shape too", async () => {
		const got = await lines({ id: "s1", type: "shape", shape: "rect", x: 0, y: 0, w: 300, h: 200, paras: [para(run("a", 24)), para(run("", 24))] });
		expect(heightOf(got[1])).toBeCloseTo(px(24) * 1.2, 3);
	});

	it("K48 a paragraph with text keeps the height its spans give it", async () => {
		const got = await lines(box([para(run("one", 28))]));
		expect(got[0]?.style.lineHeight).toBe("");
	});

	it("K48 an empty line inside a table cell is inside the span that has the size", async () => {
		const cell = { text: "", runs: [{ text: "a\n\nb", sizePt: 28 }], colspan: 1, rowspan: 1 };
		const { host } = await draw(deckOf([{ id: "tb", type: "table", x: 0, y: 0, w: 200, h: 40, colW: [200], rowH: [40], cells: [[cell]] }]), { idPrefix: "k48" });
		const span = (byId(host, "tb") as HTMLElement).querySelector<HTMLElement>("td > span");
		expect(span?.textContent).toBe("a\n\nb");
		expect(parseFloat(span?.style.fontSize || "NaN")).toBeCloseTo(px(28), 3);
	});
});
