/* X21: minor grid lines and hidden value axis labels are no longer picture-only settings in the visual editor. */
import { describe, expect, it } from "vitest";
import { buildChartForm, fillText, type Field } from "../../src/core/model/chart-form";
import type { Rec } from "../../src/core/model/util";

const CTX = { stack: "總計", item: (n: number): string => `項目 ${String(n)}` };
const category: Rec = { type: "category", data: ["a", "b"] };
const upright = (): Rec => ({ xAxis: { ...category }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] });
const lying = (): Rec => ({ xAxis: { type: "value" }, yAxis: { ...category }, series: [{ type: "bar", data: [1, 2] }] });

function field(op: Rec, name: string, nat = true): Field {
	const all = buildChartForm(op, { ...CTX, nat }).sections.flatMap((s) => s.rows.flat()).filter((x): x is Field => x.type !== "hint" && x.type !== "rowname");
	const f = all.find((x) => fillText(x.name) === name);
	if (!f) throw new Error(name);
	return f;
}
function tick(op: Rec, name: string, on: boolean): Rec {
	const f = field(op, name);
	if (f.type === "check") f.write(op, on);
	return op;
}

describe("X21 the visual editor", () => {
	it.each(["數值軸標籤", "副格線"])("X21 %s can be used with native export on or off, without the picture-only mark", (name) => {
		for (const nat of [true, false]) {
			const f = field(upright(), name, nat);
			expect(f).toMatchObject({ off: false });
			expect(f.png).toBeFalsy();
		}
	});

	it("X21 with native export on, ticking them writes the setting and unticking the labels hides them", () => {
		expect(tick(upright(), "副格線", true).yAxis).toEqual({ type: "value", minorSplitLine: { show: true } });
		expect(tick(upright(), "數值軸標籤", false).yAxis).toEqual({ type: "value", axisLabel: { show: false } });
	});

	it("X21 rounded corners stay picture-only and off", () => {
		expect(field(upright(), "圓角")).toMatchObject({ off: true, png: true });
	});

	it("X21 the minor grid belongs to the value axis, also when the bars lie down", () => {
		expect(tick(upright(), "副格線", true).yAxis).toMatchObject({ minorSplitLine: { show: true } });
		const op = tick(lying(), "副格線", true);
		expect(op.xAxis).toMatchObject({ minorSplitLine: { show: true } });
		expect(op.yAxis).toEqual(category);
		expect(field(op, "副格線")).toMatchObject({ value: true });
		expect(field(tick(op, "副格線", false), "副格線")).toMatchObject({ value: false });
	});
});
