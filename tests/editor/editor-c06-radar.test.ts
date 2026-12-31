// @vitest-environment happy-dom
/* C06: a radar chart in the chart window, worked the way a person does: picking the kind, its table, and what is said
 * about numbers outside the radar; and what the side panel says about its export (X28). */
import { afterEach, describe, expect, it } from "vitest";
import { cell, chart, closeAll, openDeck, optionOf, put, role, settle, shown, steps, tab, type Harness, type Rec } from "./chart-data-helpers";
import { openChart } from "./chart-helpers";

const bars = (id: string, ...lists: unknown[][]): Rec => chart(id, { xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { type: "value" }, series: lists.map((data, i) => ({ type: "bar", name: "AB"[i], data })) });
const radar = (id: string, max: number[], more: Rec = {}): Rec => ({
	...chart(id, { radar: { indicator: max.map((m, i) => ({ name: "abc"[i], max: m })), ...more }, series: [{ type: "radar", data: [{ name: "A", value: [1, 2, 3] }] }] }),
	native: true,
});
const kind = async (h: Harness, value: string): Promise<void> => {
	const list = Array.from(h.root.querySelectorAll<HTMLSelectElement>('[data-role="chart-modal"] select')).find((s) => Array.from(s.options).some((o) => o.value === "radar"));
	if (!list) throw new Error("no list of kinds");
	list.value = value;
	list.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
};
const note = (h: Harness): HTMLElement => role(h.root, "chart-data-note") as HTMLElement;

afterEach(closeAll);

describe("C06 the chart window with a radar chart", () => {
	it("C06 picking the kind and going back is two undo steps, and the numbers are the same", async () => {
		const h = await openDeck([bars("b", [1, 2, 3], [4, 5, 6])]);
		await openChart(h, "b");
		await kind(h, "radar");
		expect((optionOf(h, "b").series as Rec[])[0]).toMatchObject({ type: "radar", data: [{ name: "A", value: [1, 2, 3] }, { name: "B", value: [4, 5, 6] }] });
		await kind(h, "bar");
		expect(steps(h)).toBe(2);
		expect((optionOf(h, "b").series as Rec[]).map((s) => [s.type, s.name, s.data])).toEqual([["bar", "A", [1, 2, 3]], ["bar", "B", [4, 5, 6]]]);
	});

	it("C06 items in the first column, and a number outside the radar is framed and explained", async () => {
		const h = await openDeck([bars("b", [1, 2, 3])]);
		await openChart(h, "b");
		await kind(h, "radar");
		await tab(h, "data");
		expect(shown(h)).toEqual([["", "A"], ["a", "1"], ["b", "2"], ["c", "3"]]);
		expect(note(h).hidden).toBe(true);
		await put(h, 2, 1, "99");
		expect([note(h).hidden, note(h).textContent]).toEqual([false, "有 1 個數字超出最大值或最小值（框起來的格子），會畫到雷達外面。到「視覺編輯」改最大值。"]);
		expect(cell(h, 2, 1).classList.contains("dje-chart-off")).toBe(true);
	});
});

describe("X28 what the side panel says about the export of a radar chart", () => {
	it.each<[string, Rec, string]>([
		["one scale", radar("r", [10, 10, 10], { splitArea: { show: false } }), "匯出為原生圖表，"],
		["ends that differ", radar("r", [10, 20, 30]), "這張圖走 PNG，因為 PowerPoint 的雷達圖全部項目只能共用一組最大值和最小值"],
		["turned", radar("r", [10, 10, 10], { startAngle: 0 }), "這張圖走 PNG，因為 PowerPoint 的雷達圖一定有一個項目在正上方"],
	])("X28 %s", async (_what, el, words) => {
		const h = await openDeck([el]);
		await openChart(h, "r");
		expect(h.root.textContent).toContain(words);
	});
});
