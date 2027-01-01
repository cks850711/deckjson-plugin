// @vitest-environment happy-dom
/* X25: a solid color reaches the native chart however the option writes it: with a name, as rgb() or hsl(), or in hex
 * with an alpha of ff. One that is see-through is still lost, and on the list. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap, nvHex } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const cat = { type: "category", data: ["a", "b"] };
const drop = (op: Rec): string[] => {
	const m = nativeMap(op, exportLabelsFor("en"));
	return m.ok ? m.drop : [`not native: ${m.reason}`];
};

describe("X25 the forms of a color", () => {
	it.each([
		["red", "FF0000"], ["SteelBlue", "4682B4"], [" grey ", "808080"], ["rebeccapurple", "663399"],
		["rgb(1, 2, 3)", "010203"], ["rgb(1 2 3)", "010203"], ["rgba(255,136,0,1)", "FF8800"], ["rgb(100% 50% 0% / 100%)", "FF8000"], ["rgb(300, -5, 1.6)", "FF0002"],
		["hsl(120, 100%, 25%)", "008000"], ["hsla(210 50% 40% / 1)", "336699"], ["hsl(-120, 100%, 50%)", "0000FF"],
		["#112233ff", "112233"], ["#123F", "112233"], ["#abc", "AABBCC"], ["abcdef", "ABCDEF"],
	])("X25 %s is %s", (written, want) => {
		expect(nvHex(written)).toBe(want);
	});

	it.each(["rgba(1,2,3,0.5)", "#11223380", "#1238", "hsla(120, 100%, 25%, 0.3)", "transparent", "inherit", "auto", "none", "currentcolor", "zzz", "constructor", "rgb(1,2)", "rgb(a,b,c)", "", null, 5])(
		"X25 %s has no six digits",
		(written) => {
			expect(nvHex(written)).toBeNull();
		},
	);

	it("X25 they are written wherever the chart has a color, and are not on the list", async () => {
		const op: Rec = {
			title: { text: "T", left: "center", textStyle: { color: "navy" } },
			legend: { textStyle: { color: "teal" } },
			backgroundColor: "ivory",
			xAxis: { ...cat, axisLabel: { color: "maroon" }, axisLine: { lineStyle: { color: "purple" } } },
			yAxis: { splitLine: { lineStyle: { color: "rgb(1,2,3)" } } },
			series: [{ type: "bar", data: [1, 2], itemStyle: { color: "tomato", borderColor: "hsl(120,100%,25%)" }, label: { show: true, color: "gold" } }, { type: "bar", data: [2, 1] }],
			color: ["#da70d6ff"],
		};
		expect(drop(op)).toEqual([]);
		const { zip, problems } = await exportZip(deckOf([page("p1", [chart("c", op, { native: true })])]));
		expect(problems).toEqual([]);
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		for (const hex of ["000080", "008080", "FFFFF0", "800000", "800080", "010203", "FF6347", "008000", "FFD700", "DA70D6"]) expect([hex, xml.includes(`<a:srgbClr val="${hex}"/>`)]).toEqual([hex, true]);
	});

	it("X25 a slice and a point keep a color given by name", async () => {
		const pie = { series: [{ type: "pie", data: [{ name: "a", value: 1, itemStyle: { color: "red" } }, { name: "b", value: 2 }] }] };
		const dots = { xAxis: { type: "value" }, yAxis: { type: "value" }, series: [{ type: "line", data: [[1, 2], { value: [2, 3], itemStyle: { color: "lime" } }], lineStyle: { color: "hsl(0,0%,50%)" } }] };
		for (const [op, hex] of [[pie, "FF0000"], [dots, "00FF00"], [dots, "808080"]] as const) {
			expect(drop(op)).toEqual([]);
			const { zip } = await exportZip(deckOf([page("p1", [chart("c", op, { native: true })])]));
			expect(await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")).toContain(`<a:srgbClr val="${hex}"/>`);
		}
	});

	it("X20 a see-through color, a gradient and an unknown form stay on the list", () => {
		const bar = (color: unknown): Rec => ({ xAxis: cat, yAxis: {}, series: [{ type: "bar", data: [1, 2], itemStyle: { color } }] });
		expect(drop(bar("#11223380"))).toEqual(["colorForm"]);
		expect(drop(bar("lab(50% 40 59)"))).toEqual(["colorForm"]);
		expect(drop(bar({ type: "linear", colorStops: [] }))).toEqual(["gradient"]);
		expect(drop(bar("red"))).toEqual([]);
	});

	it("X25 a number too long to be one is no color, in all kinds of charts", async () => {
		const color = `hsl(${"9".repeat(400)},50%,50%)`;
		expect(nvHex(color)).toBeNull();
		const op: Rec = { title: { text: "T", left: 3, textStyle: { color } }, backgroundColor: color, xAxis: { ...cat, axisLabel: { color } }, yAxis: {}, series: [{ type: "bar", data: [1, 2], itemStyle: { color, borderColor: color } }] };
		const { zip } = await exportZip(deckOf([page("p1", [chart("c", op, { native: true })])]));
		const xml = (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
		const written = [...xml.matchAll(/srgbClr val="([^"]*)"/g)].map((m) => m[1] ?? "");
		expect(written.length).toBeGreaterThan(0);
		expect(written.filter((c) => !/^[0-9A-F]{6}$/i.test(c))).toEqual([]);
	});

	it("X25 a very long text is turned down at once", () => {
		const start = performance.now();
		for (const text of [`rgb(${"1".repeat(600)}`, `hsl(1,${"2".repeat(600)}`, `rgb(${" ,".repeat(5000)}`]) expect(nvHex(text)).toBeNull();
		expect(performance.now() - start).toBeLessThan(200);
	});
});
