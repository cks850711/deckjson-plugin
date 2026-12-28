// @vitest-environment happy-dom
/* X19: the labels of a native pie or doughnut say what they say on the canvas: name, value and percentage. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const DATA = [{ name: "a", value: 50 }, { name: "b", value: 30 }, { name: "c", value: 20 }];
const pie = (label: unknown, more: Rec = {}, op: Rec = {}): Rec => ({ ...op, series: [{ type: "pie", data: DATA, ...(label === undefined ? {} : { label }), ...more }] });

async function part(option: Rec, box: Rec = {}): Promise<Document> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", option, { native: true, ...box })])]));
	expect(problems).toEqual([]);
	return new DOMParser().parseFromString((await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "", "application/xml");
}
const val = (el: Element | undefined, tag: string): string | null => Array.from(el?.children ?? []).find((k) => k.tagName === tag)?.getAttribute("val") ?? null;

/** Each label as the parts it shows, then its separator and number format; "none" for one that shows nothing. */
async function texts(option: Rec): Promise<string[]> {
	return Array.from((await part(option)).getElementsByTagName("c:dLbl")).map((l) => {
		if (val(l, "c:delete") === "1") return "none";
		const on = [["c:showSerName", "series"], ["c:showCatName", "name"], ["c:showVal", "value"], ["c:showPercent", "percent"]].filter(([tag]) => val(l, tag ?? "") === "1").map(([, word]) => word);
		if (!on.length) return "none";
		const tags = Array.from(l.children).map((k) => k.tagName);
		const sep = l.getElementsByTagName("c:separator")[0]?.textContent;
		// The format wants the separator last in a label
		if (sep !== undefined) expect(tags[tags.length - 1]).toBe("c:separator");
		return on.join("+") + (sep === undefined ? "" : ` [${sep}]`) + (on.includes("percent") ? ` ${l.getElementsByTagName("c:numFmt")[0]?.getAttribute("formatCode") ?? ""}` : "");
	});
}
const three = (t: string): string[] => [t, t, t];

describe("X19 the labels of a native pie", () => {
	it.each<[string, unknown, string]>([
		["no label setting at all", undefined, "name"],
		["labels without a text of their own", { show: true }, "name"],
		["labels that only have a style", { fontSize: 20 }, "name"],
		["a text that is null", { formatter: null }, "name"],
		["switched off", { show: false }, "none"],
		["switched off with null, as the canvas reads it", { show: null }, "none"],
		["an empty text", { formatter: "" }, "none"],
		["{b}", { formatter: "{b}" }, "name"],
		["{c}", { formatter: "{c}" }, "value"],
		["{d}%", { formatter: "{d}%" }, "percent 0%"],
		["{b}: {c}", { formatter: "{b}: {c}" }, "name+value [: ]"],
		["{b} {d}%", { formatter: "{b} {d}%" }, "name+percent [ ] 0%"],
		["two lines", { formatter: "{b}\n{d}%" }, "name+percent [\n] 0%"],
		["all three", { formatter: "{b}, {c}, {d}%" }, "name+value+percent [, ] General"],
		["the name of the series", { formatter: "{a} & {b}" }, "series+name [ & ]"],
	])("X19 %s", async (_what, label, want) => {
		expect(await texts(pie(label))).toEqual(three(want));
	});

	it("X19 a doughnut too", async () => {
		const radius = ["40%", "70%"];
		expect(await texts(pie({ formatter: "{b}: {c}" }, { radius }))).toEqual(three("name+value [: ]"));
		expect(await texts(pie(undefined, { radius }))).toEqual(three("name"));
		expect(await texts(pie({ show: false }, { radius }))).toEqual(three("none"));
	});

	it("X19 each percentage has the decimals of the canvas: none that are 0, two at most", async () => {
		const of = (values: number[], more: Rec = {}): Promise<string[]> => texts(pie({ formatter: "{d}%" }, { data: values.map((value) => ({ value })), ...more }));
		expect(await of([1, 1])).toEqual(["percent 0%", "percent 0%"]);
		expect(await of([1, 3, 4])).toEqual(["percent 0.0%", "percent 0.0%", "percent 0%"]);
		expect(await of([1, 2])).toEqual(["percent 0.00%", "percent 0.00%"]);
		expect(await of([1, 2], { percentPrecision: 0 })).toEqual(["percent 0%", "percent 0%"]);
		expect(await of([0, 0])).toEqual(["percent 0%", "percent 0%"]);
	});

	it("X19 a slice can say something else than the others, or nothing", async () => {
		const data = [DATA[0], { ...DATA[1], label: { formatter: "{c}" } }, { ...DATA[2], label: { show: false } }];
		expect(await texts(pie({ formatter: "{b} {d}%" }, { data }))).toEqual(["name+percent [ ] 0%", "value", "none"]);
		expect(await texts(pie({ show: false }, { data: [DATA[0], { ...DATA[1], label: { show: true } }] }))).toEqual(["none", "name"]);
	});

	it("X19 the size and color of one label count when the series sets no labels", async () => {
		const label = (await part(pie(undefined, { data: [DATA[0], { ...DATA[1], label: { fontSize: 24, color: "#C00000" } }] }))).getElementsByTagName("c:dLbl")[1];
		expect(label?.getElementsByTagName("a:defRPr")[0]?.getAttribute("sz")).toBe("1800");
		expect(label?.getElementsByTagName("a:srgbClr")[0]?.getAttribute("val")).toBe("C00000");
	});

	it("X19 an item without a value has no label, one with 0 has", async () => {
		expect(await texts(pie(undefined, { data: [DATA[0], { name: "x", value: "-" }, { name: "y", value: 0 }] }))).toEqual(["name", "none", "name"]);
	});

	it.each<[string, string]>([
		["{b} ({d}%)", "name+percent [, ] 0%"],
		["{b}\n({d}%)", "name+percent [\n] 0%"],
		["{c} {b}", "name+value [ ]"],
		["{d}", "percent 0%"],
		["{c} pcs", "value"],
		["{b}: {c} / {d}%", "name+value+percent [, ] General"],
		["{n|{b}}\n{v|{c}}", "name+value [\n]"],
		["Total", "name"],
	])("X19 %s is more than a native label can say: its parts are shown, and it is on the list", async (formatter, want) => {
		expect(await texts(pie({ formatter }))).toEqual(three(want));
		const m = nativeMap(pie({ formatter }), exportLabelsFor("en"));
		expect(m.ok ? m.drop : [m.reason]).toEqual(["pieLabel"]);
	});
});

describe("X19 the labels of a native pie and its legend", () => {
	const names = ["Region North", "Region South", "Region West"].map((name, i) => ({ name, value: i + 1 }));
	/** The room in px between the circle and the legend. */
	async function room(side: "bottom" | "left" | "right", label: unknown, w: number, h: number): Promise<number> {
		const doc = await part(pie(label, { data: names }, { legend: { [side]: 0 } }), { w, h });
		const place = (tag: string): number[] => {
			const m = doc.getElementsByTagName(tag)[0]?.getElementsByTagName("c:manualLayout")[0];
			return ["c:x", "c:y", "c:w", "c:h"].map((t, i) => Number(val(m, t)) * (i % 2 ? h : w));
		};
		const [x = 0, y = 0, pw = 0, ph = 0] = place("c:plotArea");
		const [lx = 0, ly = 0, lw = 0] = place("c:legend");
		const r = Math.min(pw, ph) / 2;
		return side === "bottom" ? ly - (y + ph / 2 + r) : side === "right" ? lx - (x + pw / 2 + r) : x + pw / 2 - r - (lx + lw);
	}

	it("X19 each line of a label outside the slices has room above the legend", async () => {
		expect(await room("bottom", undefined, 400, 300)).toBeGreaterThanOrEqual(12);
		expect(await room("bottom", { formatter: "{b}\n{d}%" }, 400, 300)).toBeGreaterThanOrEqual(24);
		expect(await room("bottom", { formatter: "{b}\n{d}%", fontSize: 20 }, 400, 300)).toBeGreaterThanOrEqual(40);
	});

	it.each(["left", "right"] as const)("X19 a label fits between the slices and a legend at the %s", async (side) => {
		// "Region North" takes about 70 px at 12 px
		for (const [w, h] of [[500, 300], [600, 300], [420, 300]] as const) expect(await room(side, undefined, w, h)).toBeGreaterThanOrEqual(70);
	});

	it("X19 labels that are hidden or inside the slices take no room", async () => {
		for (const side of ["bottom", "right"] as const) {
			const hidden = await room(side, { show: false }, 420, 300);
			for (const position of ["inside", "inner", "center"]) expect(await room(side, { position }, 420, 300)).toBeCloseTo(hidden, 3);
			expect(await room(side, { fontSize: 30 }, 420, 300)).toBeGreaterThan(hidden + 10);
		}
	});
});
