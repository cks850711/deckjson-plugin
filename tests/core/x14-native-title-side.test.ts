// @vitest-environment happy-dom
/* X14: the title of a native chart stands at the side the option puts it at. PowerPoint centers a title without a place
 * of its own, whatever its text alignment is, so the place is written. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const [W, H] = [480, 320];
/** 0.1 inch: the empty edge beside the text in the box of a title. */
const INSET = 9.6;

const base: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", name: "S", data: [1, 2] }] };
const KINDS: Readonly<Record<string, Rec>> = {
	bar: base,
	"bar with a legend": { ...base, legend: {} },
	line: { ...base, series: [{ type: "line", data: [1, 2] }] },
	pie: { series: [{ type: "pie", data: [{ name: "a", value: 1 }] }] },
	doughnut: { series: [{ type: "pie", radius: ["40%", "70%"], data: [{ name: "a", value: 1 }] }] },
	scatter: { xAxis: {}, yAxis: {}, series: [{ type: "scatter", data: [[1, 2], [3, 4]] }] },
	radar: { radar: { indicator: ["a", "b", "c"].map((name) => ({ name, max: 5 })) }, series: [{ type: "radar", data: [{ name: "S", value: [1, 2, 3] }] }] },
};

const kid = (el: Element | undefined, ...path: string[]): Element | undefined =>
	path.reduce<Element | undefined>((at, tag) => Array.from(at?.children ?? []).find((k) => k.tagName === tag), el);

async function exported(option: Rec): Promise<Element | undefined> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, w: W, h: H })])]));
	expect(problems).toEqual([]);
	const doc = new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
	return kid(doc.documentElement, "c:chart");
}
/** The place of the title in px, or null when PowerPoint picks it. */
async function placeOf(title: Rec, option: Rec = base): Promise<{ x: number; y: number } | null> {
	const box = kid(await exported({ ...option, title: { text: "Sales", ...title } }), "c:title", "c:layout", "c:manualLayout");
	const at = (tag: string): number => Number(kid(box, tag)?.getAttribute("val"));
	return box ? { x: at("c:x") * W, y: at("c:y") * H } : null;
}
const lost = (title: Rec): boolean => {
	const m = nativeMap({ ...base, title: { text: "Sales", ...title } }, exportLabelsFor("en"));
	return m.ok && m.drop.includes("titlePosition");
};

describe("X14 the side of the title", () => {
	it.each(Object.entries(KINDS))("X14 left and right are written in a chart of the kind %s", async (_kind, option) => {
		const [left, right] = [await placeOf({ left: "left" }, option), await placeOf({ left: "right" }, option)];
		expect(left?.x).toBe(0);
		expect(left?.y).toBeLessThan(10);
		// "Sales" in 18 px is about 46 px wide
		expect(right?.x).toBeGreaterThan(W - 46 - 2 * INSET - 15);
		expect(right?.x).toBeLessThan(W - 46 - INSET);
	});

	it("X14 a distance from a side is kept, in px and in percent", async () => {
		// The canvas leaves 5 px of padding before the text
		expect((await placeOf({ left: 60 }))?.x).toBeCloseTo(60 + 5 - INSET, 1);
		expect((await placeOf({ left: "25%" }))?.x).toBeCloseTo(W / 4 + 5 - INSET, 1);
		expect((await placeOf({ left: 60, padding: 20 }))?.x).toBeCloseTo(60 + 20 - INSET, 1);
		const [edge, inner] = [await placeOf({ right: 40 }), await placeOf({ right: 80 })];
		expect((edge?.x ?? 0) - (inner?.x ?? 0)).toBeCloseTo(40, 1);
	});

	it("X14 a title wider than the chart still starts inside it", async () => {
		const text = "A very long title that goes on and on ".repeat(6);
		for (const left of ["left", "right", 400]) {
			const at = await placeOf({ text, left });
			expect(at?.x).toBeGreaterThanOrEqual(0);
			expect(at?.x).toBeLessThan(W * 0.2);
		}
	});

	it("X14 a title in the middle is left to PowerPoint", async () => {
		for (const title of [{ left: "center" }, { left: "50%" }]) expect(await placeOf(title)).toBeNull();
	});

	it("X14 the place comes between the text and the overlay, as the format wants it", async () => {
		const title = kid(await exported({ ...base, title: { text: "Sales", left: "right" } }), "c:title");
		expect(Array.from(title?.children ?? []).map((k) => k.tagName)).toEqual(["c:tx", "c:layout", "c:overlay"]);
	});

	it("X14 the names of the axes keep their own places", async () => {
		const named = { ...base, xAxis: { ...(base.xAxis as Rec), name: "Month" } };
		const nameAt = async (left: string): Promise<string | undefined> => {
			const axis = kid(await exported({ ...named, title: { text: "Sales", left } }), "c:plotArea", "c:catAx");
			return kid(axis, "c:title", "c:layout")?.outerHTML;
		};
		expect(await nameAt("left")).toContain("manualLayout");
		expect(await nameAt("left")).toBe(await nameAt("center"));
	});

	it("X29 a title without a word about its place stands at the left, as on the canvas", async () => {
		expect(await placeOf({})).toEqual(await placeOf({ left: "left" }));
		expect(await placeOf({ left: "auto" })).toEqual(await placeOf({ left: "left" }));
	});

	it("X20 a side that is written is not on the list, nor is none at all; one that is no place stays there", () => {
		for (const title of [{ left: "left" }, { left: "right" }, { left: 10 }, { left: "10%" }, { right: 0 }, {}]) expect([title, lost(title)]).toEqual([title, false]);
		expect(lost({ left: "nowhere" })).toBe(true);
	});
});
