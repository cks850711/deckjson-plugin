// @vitest-environment happy-dom
/* C04: a scatter chart in the chart window, worked the way a person does: picking the kind, and the data page with one
 * column of X values or one for each series. */
import { afterEach, describe, expect, it } from "vitest";
import { at, cell, chart, click, closeAll, openData, openDeck, optionOf, paste, put, role, series, settle, shown, steps, tab, type Harness, type Rec } from "./chart-data-helpers";
import { openChart } from "./chart-helpers";

const num = { type: "value" };
const scatter = (id: string, ...lists: unknown[][]): Rec => chart(id, { xAxis: { ...num }, yAxis: { ...num }, series: lists.map((data, i) => ({ type: "scatter", name: "AB"[i], data })) });
const bars = chart("b", { xAxis: { type: "category", data: ["Jan", "Feb"] }, yAxis: { ...num }, series: [{ type: "bar", name: "A", data: [3, 4] }] });
const button = (h: Harness, r: string): HTMLButtonElement => role(h.root, r) as HTMLButtonElement;
const kind = async (h: Harness, value: string): Promise<void> => {
	const list = Array.from(h.root.querySelectorAll<HTMLSelectElement>('[data-role="chart-modal"] select')).find((s) => Array.from(s.options).some((o) => o.value === "scatter"));
	if (!list) throw new Error("no list of kinds");
	list.value = value;
	list.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
};
/** What the lists of the window are set to. */
const kinds = (h: Harness): string[] => Array.from(h.root.querySelectorAll<HTMLSelectElement>('[data-role="chart-modal"] select')).map((s) => s.value);

afterEach(closeAll);

describe("C04 the chart window with a scatter chart", () => {
	it("C04 picking the kind and going back is two undo steps, and nothing is lost", async () => {
		const h = await openDeck([bars]);
		await openChart(h, "b");
		const before = JSON.stringify(optionOf(h, "b"));
		await kind(h, "scatter");
		expect(series(h, "b")).toEqual([{ type: "scatter", name: "A", data: [{ name: "Jan", value: [1, 3] }, { name: "Feb", value: [2, 4] }] }]);
		await kind(h, "bar");
		expect([(optionOf(h, "b").xAxis as Rec).data, series(h, "b")[0]?.data]).toEqual([["Jan", "Feb"], [3, 4]]);
		expect(steps(h)).toBe(2);
		expect(JSON.stringify(optionOf(h, "b"))).toBe(before);
	});

	it("C04 one column of X for all, then one for each series, which stays while the values are the same", async () => {
		const h = await openDeck([scatter("s", [[1, 2], [3, 4]], [[1, 5], [3, 6]])]);
		await openData(h, "s");
		expect(shown(h)).toEqual([["", "A", "B"], ["1", "2", "5"], ["3", "4", "6"]]);
		expect([button(h, "chart-x-apart").hidden, button(h, "chart-x-apart").getAttribute("aria-pressed")]).toEqual([false, "false"]);
		click(button(h, "chart-x-apart"));
		const apart = [["", "A", "", "B"], ["1", "2", "1", "5"], ["3", "4", "3", "6"]];
		expect(shown(h)).toEqual(apart);
		expect(steps(h)).toBe(0);
		await put(h, 1, 2, "9");
		await put(h, 1, 2, "1");
		expect(shown(h)).toEqual(apart);
		expect(button(h, "chart-x-apart").disabled).toBe(false);
		await put(h, 1, 2, "9");
		expect(series(h, "s").map((s) => s.data)).toEqual([[[1, 2], [3, 4]], [[9, 5], [3, 6]]]);
		expect(button(h, "chart-x-apart").disabled).toBe(true);
	});

	it("C04 axes that say no type count in numbers, so the points can be edited", async () => {
		const h = await openDeck([chart("s", { xAxis: {}, yAxis: {}, series: [{ type: "scatter", name: "A", data: [[1, 2], [3, 4]] }] })]);
		await openChart(h, "s");
		expect(kinds(h)).toContain("scatter");
		await tab(h, "data");
		expect(shown(h)).toEqual([["", "A"], ["1", "2"], ["3", "4"]]);
		expect(button(h, "chart-x-apart").hidden).toBe(false);
		await put(h, 1, 0, "9");
		expect(series(h, "s")[0]?.data).toEqual([[9, 2], [3, 4]]);
	});

	it("C04 an axis without a type that has names does not: it is no scatter chart", async () => {
		const h = await openDeck([chart("s", { xAxis: { data: ["Jan", "Feb"] }, yAxis: {}, series: [{ type: "scatter", name: "A", data: [1, 2] }] })]);
		await openChart(h, "s");
		expect(kinds(h)).not.toContain("scatter");
	});

	it("C04 X values that become alike on the way do not take the columns away", async () => {
		const h = await openDeck([scatter("s", [[1, 2]], [[12, 5]])]);
		await openData(h, "s");
		for (const t of ["1", "15"]) {
			await put(h, 1, 2, t);
			expect(shown(h)[1]).toEqual(["1", "2", t, "5"]);
		}
		expect(series(h, "s")[1]?.data).toEqual([[15, 5]]);
	});

	it("C04 X columns have no name to write, and a new series starts at its own name", async () => {
		const h = await openDeck([scatter("s", [[1, 2]], [[7, 5]])]);
		await openData(h, "s");
		expect([0, 1, 2, 3].map((c) => cell(h, 0, c).readOnly)).toEqual([true, false, true, false]);
		expect(cell(h, 1, 2).getAttribute("aria-label")).toContain("系列 2 的 X");
		cell(h, 1, 0).focus();
		click(button(h, "chart-col-add"));
		await settle(h);
		expect(series(h, "s").map((s) => s.name)).toEqual(["A", "B", "數列 3"]);
		expect(at(h)).toBe("0,5");
	});

	it("C04 with a cell of an X column selected, the column buttons take the whole series", async () => {
		const h = await openDeck([scatter("s", [[1, 2]], [[7, 5]])]);
		await openData(h, "s");
		cell(h, 1, 2).focus();
		click(button(h, "chart-col-del"));
		await settle(h);
		expect(series(h, "s")).toEqual([{ type: "scatter", name: "A", data: [[1, 2]] }]);
	});

	it("C04 a range from a spreadsheet with X and Y of each series", async () => {
		const h = await openDeck([scatter("s", [[1, 2]])]);
		await openData(h, "s");
		click(button(h, "chart-x-apart"));
		paste(h, 0, 0, "X\t甲\tX\t乙\n0.7\t2.7\t5\t1.5\n1.8\t3.2\t6\t-1\n");
		await settle(h);
		expect(series(h, "s").map((s) => [s.name, s.data])).toEqual([["甲", [[0.7, 2.7], [1.8, 3.2]]], ["乙", [[5, 1.5], [6, -1]]]]);
		expect(steps(h)).toBe(1);
	});

	it("C04 the button is only there for scatter charts, and another chart starts anew", async () => {
		const h = await openDeck([scatter("s", [[1, 2]]), scatter("s2", [[1, 2]]), bars]);
		await openData(h, "s");
		click(button(h, "chart-x-apart"));
		expect(shown(h)[0]).toHaveLength(2);
		await openChart(h, "s2");
		await tab(h, "data");
		expect(button(h, "chart-x-apart").getAttribute("aria-pressed")).toBe("false");
		await openChart(h, "b");
		await tab(h, "data");
		expect(button(h, "chart-x-apart").hidden).toBe(true);
	});
});
