import { describe, expect, it } from "vitest";
import { buildChartForm, fillText, type ChartForm, type Field } from "../../src/core/model/chart-form";
import type { Rec } from "../../src/core/model/util";

/* C02: the visual page of the chart window as a description (what each field is, what it shows, what writing
   it does to the option), built from an option without touching it. */

const CTX = { nat: false, stack: "總計", item: (n: number): string => `項目 ${String(n)}` };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const handwritten = (): Rec => ({
	title: { text: "Sales", subtext: "by region", textStyle: { color: "#333333" } },
	tooltip: { trigger: "axis" },
	legend: { top: 4, data: ["A", "B"] },
	grid: { left: 40, containLabel: true },
	xAxis: { type: "category", data: ["a", "b"], axisLabel: { interval: 0 } },
	yAxis: { type: "value", min: 0, splitLine: { lineStyle: { type: "dashed", color: "#CCCCCC" } } },
	series: [
		{ name: "A", type: "line", data: [1, 2], markLine: { data: [{ yAxis: 1 }] }, itemStyle: { color: "#E63946" } },
		{ name: "B", type: "line", data: [2, 3], lineStyle: { width: 3, color: "#2D6A4F" } },
	],
});

const fields = (f: ChartForm): Field[] => f.sections.flatMap((s) => s.rows.flat()).filter((i): i is Field => i.type !== "hint" && i.type !== "rowname");
const find = (f: ChartForm, sec: string, type: string, name: string, row = ""): Field => {
	for (const s of f.sections) {
		let rowName = "";
		for (const r of s.rows) {
			rowName = "";
			for (const it of r) {
				if (it.type === "rowname") rowName = fillText(it.name);
				else if (it.type !== "hint" && fillText(s.title) === sec && it.type === type && fillText(it.name) === name && rowName === row) return it;
			}
		}
	}
	throw new Error(`no field ${sec}|${row}|${type}|${name}`);
};
const section = (f: ChartForm, title: string): ChartForm["sections"][number] => {
	const s = f.sections.find((x) => fillText(x.title) === title);
	if (!s) throw new Error(`no section ${title}`);
	return s;
};

describe("C02 the form is read from the option and does not touch it", () => {
	it("C02 building the form from a frozen option works and shows what the hand-written settings hold", () => {
		const op = handwritten();
		const deepFreeze = (v: unknown): void => {
			if (typeof v !== "object" || v === null) return;
			Object.freeze(v);
			Object.values(v).forEach(deepFreeze);
		};
		deepFreeze(op);
		const f = buildChartForm(op, CTX);
		expect(find(f, "標題", "text", "圖表標題")).toMatchObject({ value: "Sales" });
		expect(find(f, "圖例", "check", "顯示")).toMatchObject({ value: true });
		expect(find(f, "圖例", "select", "")).toMatchObject({ value: "top", off: false });
		expect(find(f, "座標軸", "number", "數值軸最小")).toMatchObject({ shown: "0" });
		expect(find(f, "格線", "select", "")).toMatchObject({ value: "dashed" });
		expect(find(f, "格線", "color", "格線顏色")).toMatchObject({ value: "CCCCCC" });
		expect(find(f, "系列外觀", "color", "線與資料點的顏色", "A")).toMatchObject({ value: "E63946" });
	});

	it("C02 a line series that only has a line colour shows that colour and writes both colours", () => {
		const op = handwritten();
		const f = buildChartForm(op, CTX);
		const field = find(f, "系列外觀", "color", "線與資料點的顏色", "B");
		expect(field).toMatchObject({ value: "2D6A4F" });
		if (field.type === "color") field.write(op, "112233");
		const b = (op.series as Rec[])[1] as Rec;
		expect(b.itemStyle).toEqual({ color: "#112233" });
		expect(b.lineStyle).toEqual({ width: 3, color: "#112233" });
	});
});

describe("C02 a field writes only its own cell", () => {
	it("C02 the title font size keeps the colour, the text and the subtitle", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "標題", "number", "字級");
		if (f.type === "number") f.write(op, 32);
		expect(op.title).toEqual({ text: "Sales", subtext: "by region", textStyle: { color: "#333333", fontSize: 32 } });
	});

	it("C02 clearing the title text removes only the text", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "標題", "text", "圖表標題");
		if (f.type === "text") f.write(op, "");
		expect(op.title).toEqual({ subtext: "by region", textStyle: { color: "#333333" } });
	});

	it("C02 a new title gets the centre alignment and the alignment list needs a title first", () => {
		const op: Rec = { series: [{ type: "bar", data: [1] }], xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" } };
		const before = buildChartForm(op, CTX);
		expect(find(before, "標題", "select", "")).toMatchObject({ off: true, value: "center" });
		const f = find(before, "標題", "text", "圖表標題");
		if (f.type === "text") f.write(op, "Hello");
		expect(op.title).toEqual({ text: "Hello", left: "center" });
		expect(find(buildChartForm(op, CTX), "標題", "select", "")).toMatchObject({ off: false });
	});

	it("C02 the legend position replaces the other sides and keeps the hand-written legend data", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "圖例", "select", "");
		if (f.type === "select") f.write(op, "left");
		expect(op.legend).toEqual({ left: 5, data: ["A", "B"] });
	});

	it("C02 hiding the legend writes show false and showing it again removes the key", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "圖例", "check", "顯示");
		if (f.type === "check") f.write(op, false);
		expect(op.legend).toEqual({ top: 4, data: ["A", "B"], show: false });
		const g = find(buildChartForm(op, CTX), "圖例", "check", "顯示");
		if (g.type === "check") g.write(op, true);
		expect(op.legend).toEqual({ top: 4, data: ["A", "B"] });
	});

	it("C02 showing a legend that did not exist puts it at the bottom", () => {
		const op: Rec = { series: [{ type: "bar", data: [1] }], xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" } };
		const f = find(buildChartForm(op, CTX), "圖例", "check", "顯示");
		if (f.type === "check") f.write(op, true);
		expect(op.legend).toEqual({ bottom: 5 });
	});

	it("C02 the minimum of the value axis keeps the other settings of that axis", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "座標軸", "number", "數值軸最小");
		if (f.type === "number") f.write(op, 5);
		expect(op.yAxis).toEqual({ type: "value", min: 5, splitLine: { lineStyle: { type: "dashed", color: "#CCCCCC" } } });
		if (f.type === "number") f.write(op, undefined);
		expect((op.yAxis as Rec).min).toBeUndefined();
	});

	it("C02 the grid colour keeps the hand-written dashed style and choosing solid removes only the type", () => {
		const op = handwritten();
		const c = find(buildChartForm(op, CTX), "格線", "color", "格線顏色");
		if (c.type === "color") c.write(op, "E63946");
		expect(((op.yAxis as Rec).splitLine as Rec).lineStyle).toEqual({ type: "dashed", color: "#E63946" });
		const s = find(buildChartForm(op, CTX), "格線", "select", "");
		if (s.type === "select") s.write(op, "solid");
		expect(((op.yAxis as Rec).splitLine as Rec).lineStyle).toEqual({ color: "#E63946" });
	});

	it("C02 turning the category labels off keeps the hand-written label interval", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "座標軸", "check", "類別軸標籤");
		if (f.type === "check") f.write(op, false);
		expect((op.xAxis as Rec).axisLabel).toEqual({ interval: 0, show: false });
	});

	it("C02 the axis line switch writes both axes and gives the key back when switched on again", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "座標軸", "check", "軸線");
		if (f.type === "check") f.write(op, false);
		expect([(op.xAxis as Rec).axisLine, (op.yAxis as Rec).axisLine]).toEqual([{ show: false }, { show: false }]);
		if (f.type === "check") f.write(op, true);
		expect([(op.xAxis as Rec).axisLine, (op.yAxis as Rec).axisLine]).toEqual([{}, {}]);
	});

	it("C02 data labels on turns the label on for every series and off only removes the show keys", () => {
		const op = handwritten();
		(((op.series as Rec[])[1]) as Rec).label = { position: "top" };
		const f = find(buildChartForm(op, CTX), "資料標籤", "check", "顯示");
		if (f.type === "check") f.write(op, true);
		expect((op.series as Rec[]).map((s) => (s.label as Rec).show)).toEqual([true, true]);
		if (f.type === "check") f.write(op, false);
		expect((op.series as Rec[]).map((s) => s.label)).toEqual([{}, { position: "top" }]);
	});

	it("C02 stacking is written to every series with the given name and removed again", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "系列外觀", "check", "堆疊");
		if (f.type === "check") f.write(op, true);
		expect((op.series as Rec[]).map((s) => s.stack)).toEqual(["總計", "總計"]);
		if (f.type === "check") f.write(op, false);
		expect((op.series as Rec[]).map((s) => "stack" in s)).toEqual([false, false]);
	});

	it("C02 the plot margin keeps the other grid keys and an empty margin removes only itself", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "版面", "number", "右");
		if (f.type === "number") f.write(op, 70);
		expect(op.grid).toEqual({ left: 40, containLabel: true, right: 70 });
		if (f.type === "number") f.write(op, undefined);
		expect(op.grid).toEqual({ left: 40, containLabel: true });
	});

	it("C02 the chart background starts white and goes away when switched off", () => {
		const op = handwritten();
		const f = find(buildChartForm(op, CTX), "版面", "check", "圖表底色");
		if (f.type === "check") f.write(op, true);
		expect(op.backgroundColor).toBe("#FFFFFF");
		if (f.type === "check") f.write(op, false);
		expect("backgroundColor" in op).toBe(false);
	});

	it("C02 a pie slice keeps its value and name when it is given a colour", () => {
		const op = pieOption();
		const f = find(buildChartForm(op, CTX), "各項顏色", "color", "", "Red");
		if (f.type === "color") f.write(op, "2D6A4F");
		expect((((op.series as Rec[])[0] as Rec).data as Rec[])[0]).toEqual({ name: "Red", value: 3, itemStyle: { color: "#2D6A4F" } });
	});

	it("C02 the inner size of a pie makes it a doughnut, zero makes it solid", () => {
		const op = pieOption();
		const f = find(buildChartForm(op, CTX), "各項顏色", "number", "內圈大小");
		if (f.type === "number") f.write(op, 50);
		expect(((op.series as Rec[])[0] as Rec).radius).toEqual(["50%", "70%"]);
		if (f.type === "number") f.write(op, 0);
		expect(((op.series as Rec[])[0] as Rec).radius).toBeUndefined();
	});
});

describe("C02 what is switched off and why", () => {
	it("C02 with native export on, the setting that only the picture has is switched off with the reason", () => {
		const f = buildChartForm(bars(), { ...CTX, nat: true });
		expect(find(f, "系列外觀", "number", "圓角", "數列 1")).toMatchObject({ off: true, png: true, reason: "原生圖表無此設定。要使用請先取消側欄的「匯出為原生圖表」" });
		// X21: these two are exported natively
		for (const x of [find(f, "座標軸", "check", "數值軸標籤"), find(f, "格線", "check", "副格線")]) expect(x).toMatchObject({ off: false, png: false });
		expect(find(f, "座標軸", "check", "類別軸標籤")).toMatchObject({ off: false });
	});

	it("C02 with native export off the same setting is usable and still marked as picture only", () => {
		const f = buildChartForm(bars(), CTX);
		expect(find(f, "座標軸", "check", "數值軸標籤")).toMatchObject({ off: false, png: false });
		expect(find(f, "系列外觀", "number", "圓角", "數列 1")).toMatchObject({ off: false, png: true });
	});

	it("C02 a custom label formatter locks the data label switch and says why", () => {
		const op = bars();
		((op.series as Rec[])[0] as Rec).label = { show: true, formatter: "{b}: {c}" };
		const f = buildChartForm(op, CTX);
		expect(find(f, "資料標籤", "check", "顯示")).toMatchObject({ off: true, reason: "有自訂 formatter 樣板，請用 option JSON 分頁編輯" });
		expect(fields(f).some((x) => x.type === "color" && fillText(x.name) === "標籤顏色")).toBe(false);
		expect(section(f, "資料標籤").notes.length).toBe(1);
	});

	it("C02 a chart the panel does not cover has a switched off kind list and a hint, the other fields still work", () => {
		const op: Rec = { series: [{ type: "scatter", data: [[1, 2]] }] };
		const f = buildChartForm(op, CTX);
		expect(find(f, "圖種", "select", "")).toMatchObject({ off: true, value: "" });
		const hint = section(f, "圖種").rows.flat().find((i) => i.type === "hint");
		expect(hint && fillText(hint.text)).toBe("目前是 scatter，面板不涵蓋此圖種");
		const t = find(f, "標題", "text", "圖表標題");
		if (t.type === "text") t.write(op, "Scatter");
		expect((op.title as Rec).text).toBe("Scatter");
	});

	it("C02 two series to pie asks first and one series does not", () => {
		const two = find(buildChartForm(handwritten(), CTX), "圖種", "select", "");
		const one = find(buildChartForm(bars(), CTX), "圖種", "select", "");
		if (two.type !== "select" || one.type !== "select") throw new Error("not selects");
		expect(two.ask?.(handwritten(), "pie")).toEqual(["圓餅圖只能畫一個系列。轉換後只保留第一個系列「{0}」，其餘 {1} 個會被移除。要繼續嗎？", "A", 1]);
		expect(two.ask?.(handwritten(), "bar")).toBeNull();
		expect(one.ask?.(bars(), "pie")).toBeNull();
	});

	it("C02 which fields repaint the window afterwards: the ticks, lists and colours do, typed text and numbers do not", () => {
		const f = buildChartForm(handwritten(), CTX);
		const redraws = (t: string): boolean[] => fields(f).filter((x) => x.type === t).map((x) => x.redraw);
		expect(new Set(redraws("check"))).toEqual(new Set([true]));
		expect(new Set(redraws("select"))).toEqual(new Set([true]));
		expect(new Set(redraws("color"))).toEqual(new Set([true]));
		expect(new Set(redraws("number"))).toEqual(new Set([false]));
		expect(new Set(redraws("text"))).toEqual(new Set([false]));
	});
});

function bars(): Rec {
	return { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] };
}

function pieOption(): Rec {
	return clone({ series: [{ type: "pie", data: [{ name: "Red", value: 3 }, { name: "Pear", value: 5 }] }] });
}
