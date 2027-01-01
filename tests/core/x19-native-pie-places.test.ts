// @vitest-environment happy-dom
/* X19: the labels of a native pie stand where the canvas has them, outside the slices unless the option says
 * otherwise, and the circle leaves them room. Read back from the exported file. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const DATA = [{ name: "甲產品", value: 42 }, { name: "乙產品", value: 28 }, { name: "丙產品", value: 18 }, { name: "丁產品", value: 5 }];
const RING = ["40%", "70%"];
const pie = (s: Rec = {}, op: Rec = {}): Rec => ({ ...op, series: [{ type: "pie", data: DATA, ...s }] });

async function part(option: Rec, w = 610, h = 335): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, w, h })])]));
	expect(problems).toEqual([]);
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}
const parse = (xml: string): Document => new DOMParser().parseFromString(xml, "application/xml");
const kid = (el: Element | undefined, tag: string): Element | undefined => Array.from(el?.children ?? []).find((k) => k.tagName === tag);

/** The place of each label, "none" for one that is not drawn and "-" for one without a place. */
async function places(option: Rec): Promise<string[]> {
	return Array.from(parse(await part(option)).getElementsByTagName("c:dLbl")).map((l) => {
		if (kid(l, "c:delete") || kid(l, "c:showCatName")?.getAttribute("val") !== "1") return "none";
		const tags = Array.from(l.children).map((k) => k.tagName);
		if (!tags.includes("c:dLblPos")) return "-";
		// The order the format wants, and only one
		expect(tags.slice(tags.indexOf("c:txPr"), tags.indexOf("c:txPr") + 3)).toEqual(["c:txPr", "c:dLblPos", "c:showLegendKey"]);
		return kid(l, "c:dLblPos")?.getAttribute("val") ?? "";
	});
}
const four = (p: string): string[] => [p, p, p, p];
const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : [m.reason];
};

describe("X19 the place of the labels of a native pie", () => {
	it.each<[string, Rec | undefined, string]>([
		["not set", undefined, "outEnd"],
		["null", { position: null }, "outEnd"],
		["outside", { position: "outside" }, "outEnd"],
		["outer", { position: "outer" }, "outEnd"],
		["a word only other charts know, which the canvas takes for outside", { position: "insideTop" }, "outEnd"],
		["inside", { position: "inside" }, "ctr"],
		["inner", { position: "inner" }, "ctr"],
		["center", { position: "center" }, "ctr"],
	])("X19 %s", async (_what, label, want) => {
		expect(await places(pie({ label }))).toEqual(four(want));
	});

	it("X19 the settings behind the slices, for one that is added later, follow the series", async () => {
		const last = async (label: Rec): Promise<string | null | undefined> => kid(parse(await part(pie({ label }))).getElementsByTagName("c:dLbls")[0], "c:dLblPos")?.getAttribute("val");
		expect([await last({}), await last({ position: "inner" })]).toEqual(["outEnd", "ctr"]);
	});

	it("X19 a slice can have a place of its own", async () => {
		const data = [DATA[0], { ...DATA[1], label: { position: "inside" } }, { ...DATA[2], label: { show: false } }, { ...DATA[3], label: { position: null } }];
		expect(await places(pie({ data }))).toEqual(["outEnd", "ctr", "none", "outEnd"]);
		expect(await places(pie({ label: { position: "inner" }, data: [DATA[0], { ...DATA[1], label: { position: "outer" } }] }))).toEqual(["ctr", "outEnd"]);
		expect(await places(pie({ label: { show: false }, data: [DATA[0], { ...DATA[1], label: { show: true } }] }))).toEqual(["none", "outEnd"]);
	});

	it("X19 the format has no place for the labels of a doughnut: none is written", async () => {
		for (const label of [undefined, { position: "outside" }, { position: "inside" }]) {
			expect(await part(pie({ radius: RING, label }))).not.toContain("dLblPos");
		}
	});

	it("X19 only places that are not kept are on the list", () => {
		const own = (position: string): Rec => ({ data: [DATA[0], { ...DATA[1], label: { position } }] });
		for (const kept of [pie(), pie({ label: { position: "outer" } }), pie({ label: { position: "inner" } }), pie(own("inside")), pie({ radius: RING }), pie({ radius: RING, label: { position: "inner" } }), pie({ radius: RING, label: { show: false, position: "center" } })]) {
			expect(lost(kept)).toEqual([]);
		}
		// All in the middle of the pie, or beside a ring: a native label can be neither
		for (const gone of [pie({ label: { position: "center" } }), pie(own("center")), pie({ radius: RING, label: { position: "outside" } }), pie({ radius: RING, label: { position: "center" } }), pie({ radius: RING, ...own("outer") })]) {
			expect(lost(gone)).toEqual(["labelPosition"]);
		}
	});
});

interface Box { l: number; t: number; r: number; b: number }

/** The boxes in px: the circle, the legend, and the labels at the least size their texts need. */
async function drawn(option: Rec, w: number, h: number, em = 12): Promise<{ circle: Box; labels: Box[]; legend: Box | null }> {
	const doc = parse(await part(option, w, h));
	const at = (tag: string): Box | null => {
		const m = doc.getElementsByTagName(tag)[0]?.getElementsByTagName("c:manualLayout")[0];
		if (!m) return null;
		const [x, y, bw, bh] = ["c:x", "c:y", "c:w", "c:h"].map((t, i) => Number(kid(m, t)?.getAttribute("val")) * (i % 2 ? h : w)) as [number, number, number, number];
		return { l: x, t: y, r: x + bw, b: y + bh };
	};
	const plot = at("c:plotArea") as Box;
	const [cx, cy, r] = [(plot.l + plot.r) / 2, (plot.t + plot.b) / 2, Math.min(plot.r - plot.l, plot.b - plot.t) / 2];
	const data = ((option.series as Rec[])[0]?.data as { name: string; value: number }[]);
	const sum = data.reduce((a, d) => a + d.value, 0);
	let before = 0;
	const labels = data.map((d) => {
		const angle = ((before + d.value / 2) / sum) * 2 * Math.PI;
		before += d.value;
		const [tw, th] = [[...d.name].length * em, em];
		const [x, y] = [cx + r * Math.sin(angle), cy - r * Math.cos(angle)];
		return { l: Math.sin(angle) < 0 ? x - tw : x, r: Math.sin(angle) < 0 ? x : x + tw, t: Math.cos(angle) > 0 ? y - th : y, b: Math.cos(angle) > 0 ? y : y + th };
	});
	return { circle: { l: cx - r, t: cy - r, r: cx + r, b: cy + r }, labels, legend: at("c:legend") };
}
const apart = (a: Box, b: Box): boolean => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;

describe("X19 the room for the labels outside a native pie", () => {
	const title = { text: "Title", left: "center", textStyle: { fontSize: 14 } };
	const LEGENDS: [string, Rec][] = [["none", {}], ["top", { legend: { top: 0 } }], ["bottom", { legend: { bottom: 0 } }], ["left", { legend: { left: 0, orient: "vertical" } }], ["right", { legend: { right: 0, orient: "vertical" } }]];

	it.each(LEGENDS)("X19 legend %s: they stay in the chart and clear of title and legend", async (_side, op) => {
		for (const [w, h] of [[610, 335], [300, 300], [260, 420]] as const) {
			for (const s of [{}, { radius: "100%" }, { radius: "60%", center: ["20%", "85%"] }, { startAngle: 200 }]) {
				const got = await drawn(pie(s, { ...op, title }), w, h);
				for (const b of [...got.labels, got.circle]) {
					expect(b.l >= 0 && b.r <= w && b.b <= h).toBe(true);
					expect(b.t).toBeGreaterThanOrEqual(14 * 1.2);
					if (got.legend) expect(apart(b, got.legend)).toBe(true);
				}
				expect(got.circle.r - got.circle.l).toBeGreaterThan(Math.min(w, h) * 0.25);
			}
		}
	});

	it("X19 where there is room the circle has the size and place of the canvas", async () => {
		const of = async (s: Rec): Promise<number[]> => {
			const { circle: c } = await drawn(pie(s), 600, 400);
			return [(c.l + c.r) / 2, (c.t + c.b) / 2, (c.r - c.l) / 2].map(Math.round);
		};
		expect(await of({})).toEqual([300, 200, 150]);
		expect(await of({ radius: "50%" })).toEqual([300, 200, 100]);
		expect(await of({ radius: [0, 80] })).toEqual([300, 200, 80]);
		expect(await of({ radius: "50%", center: ["40%", 180] })).toEqual([240, 180, 100]);
		expect(await of({ radius: "50%", left: 200, bottom: "10%" })).toEqual([400, 180, 90]);
		expect(await of({ radius: "50%", width: 300, height: 200 })).toEqual([150, 100, 50]);
	});

	it("X19 large and long labels make the circle smaller, never nothing", async () => {
		const size = async (s: Rec, w = 400, h = 300): Promise<number> => { const { circle: c } = await drawn(pie(s), w, h); return c.r - c.l; };
		expect(await size({ label: { fontSize: 40 } })).toBeLessThan((await size({})) - 20);
		const long = DATA.map((d) => ({ ...d, name: d.name.repeat(12) }));
		for (const [w, h] of [[400, 300], [120, 60], [60, 200]] as const) expect(await size({ data: long }, w, h)).toBeGreaterThan(0);
	});
});

/* The sums are those of the chart parts at 4fb6406, before labels had a place. The one of the doughnut is
 * later: its hole is now the inner radius over the outer one (X18), the rest of the part is the same. Those with a title have it at the left since X29. */
describe("X19 charts without labels outside a pie", () => {
	const cat = { type: "category", data: ["a", "b", "c"] };
	const op = { title: { text: "Title" }, legend: { right: 0 } };
	it.each<[string, Rec, string]>([
		["a pie without labels", pie({ label: { show: false } }, op), "c6436390f900612f"],
		["a pie without labels or legend", pie({ label: { show: false }, radius: "50%" }), "bd19a8848579c938"],
		["a pie with its labels inside", pie({ label: { position: "inside" } }, op), "31541248773d567f"],
		["a doughnut", pie({ radius: RING }, op), "37f62bfd583d380b"],
		["a line chart", { ...op, xAxis: cat, yAxis: {}, series: [{ type: "line", data: [1, 2, 3], label: { show: true, position: "top" } }] }, "650a6ffcd22b6832"],
		["an area chart", { ...op, xAxis: cat, yAxis: {}, series: [{ type: "line", areaStyle: {}, data: [1, 2, 3], label: { show: true, position: "inside" } }] }, "1e3ac1f074adaf9f"],
	])("X19 %s: the chart part is the same, byte for byte", async (_what, option, sum) => {
		expect(createHash("sha256").update(await part(option)).digest("hex").slice(0, 16)).toBe(sum);
	});
});
