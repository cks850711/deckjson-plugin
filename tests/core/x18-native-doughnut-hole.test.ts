// @vitest-environment happy-dom
/* X18: the hole of a native doughnut is as large as on the canvas, where a radius may be a percentage, a number of px or a
 * text, and the two may come in any order. Read back from the exported file. What the canvas draws was read off the SVG ECharts 5.5.1 makes of the
 * same options. */
import { describe, expect, it } from "vitest";
import { exportLabelsFor } from "../../src/core/export/labels";
import { nativeMap } from "../../src/core/export/native-chart";
import { chart, deckOf, exportZip, page, type Rec } from "./export-zip-helpers";

const first = (xml: string, re: RegExp): string => re.exec(xml)?.[1] ?? "none";
async function xmlOf(option: Rec, size: Rec = {}): Promise<string> {
	const { zip, problems } = await exportZip(deckOf([page("p1", [chart("ch", option, { native: true, ...size })])]));
	expect(problems).toEqual([]);
	return (await zip.file(/^ppt\/charts\/chart\d+\.xml$/)[0]?.async("string")) ?? "";
}
const lost = (option: Rec): string[] => {
	const m = nativeMap(option, exportLabelsFor("en"));
	return m.ok ? m.drop : ["not native"];
};

describe("X18 the hole of a doughnut", () => {
	const pie = (radius: unknown, more: Rec = {}): Rec => ({ series: [{ type: "pie", radius, data: [1, 2], label: { show: false }, ...more }] });
	const hole = async (option: Rec, size: Rec = {}): Promise<string> => first(await xmlOf(option, size), /<c:holeSize val="([^"]*)"/);

	it.each([
		[["40%", "70%"], "57"],
		[["35%", "60%"], "58"],
		[[40, 80], "50"],
		[["40", "80"], "50"],
		[["30px", 40], "75"],
		// Given the wrong way round the canvas draws the same ring
		[["70%", "40%"], "57"],
		// The format goes to 90, and PowerPoint has nothing below 10
		[["98%", "100%"], "90"],
		[["2%", "80%"], "10"],
		[["50%", "50%"], "90"],
	])("X18 radius %j is a hole of %s percent of the ring", async (radius, share) => {
		expect(await hole(pie(radius))).toBe(share);
	});

	it.each([["60%"], [60], [["0%", "70%"]], [[0, 60]], [["70%", "0%"]], [["40%"]], [["40%", "abc"]], [[null, "60%"]], [["-5%", "60%"]]])("X18 radius %j has no hole", async (radius) => {
		const xml = await xmlOf(pie(radius));
		expect(xml).toContain("<c:pieChart>");
		expect(xml).not.toContain("<c:holeSize");
	});

	it("X18 a percentage next to a length in px goes by the size of the chart", async () => {
		// Half of the shorter side is 100 px
		expect(await hole(pie([40, "80%"]), { w: 400, h: 200 })).toBe("50");
		expect(await hole(pie(["40%", 50]), { w: 200, h: 400 })).toBe("80");
		// The box of the series counts, not the chart
		expect(await hole(pie([20, "80%"], { top: 50, bottom: "25%" }), { w: 400, h: 200 })).toBe("50");
		expect(await hole(pie([20, "80%"], { width: 100 }), { w: 400, h: 200 })).toBe("50");
	});

	it("X18 without the size of the chart a mixed radius is still a doughnut", () => {
		const m = nativeMap(pie([40, "80%"]), exportLabelsFor("en"));
		expect(m.ok && [m.type, m.opts.holeSize]).toEqual(["doughnut", 50]);
	});

	it("X18 a pie whose larger radius comes first has the size of the canvas", async () => {
		const label = { label: { show: true } };
		const xml = await xmlOf(pie(["60%", "0%"], label));
		expect(xml).toBe(await xmlOf(pie(["0%", "60%"], label)));
		expect(await xmlOf(pie(["60%"], label))).toBe(xml);
	});

	it("X18 labels outside a pie are kept when the larger radius comes first, those of a ring are not", () => {
		const outside = { label: { position: "outside" } };
		expect(lost(pie(["70%", "0%"], outside))).toEqual([]);
		expect(lost(pie(["0%", "70%"], outside))).toEqual([]);
		expect(lost(pie(["70%", "40%"], outside))).toEqual(["labelPosition"]);
	});
});
