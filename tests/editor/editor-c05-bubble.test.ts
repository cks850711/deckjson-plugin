// @vitest-environment happy-dom
/* C05: a bubble chart in the chart window, worked the way a person does: picking the kind, its three columns for each
 * series, and what is said about bubbles that are not drawn. */
import { afterEach, describe, expect, it } from "vitest";
import { cell, chart, click, closeAll, openData, openDeck, optionOf, paste, put, role, series, settle, shown, steps, tab, type Harness, type Rec } from "./chart-data-helpers";
import { openChart } from "./chart-helpers";

const num = { type: "value" };
const plot = (id: string, type: string, ...lists: unknown[][]): Rec => chart(id, { xAxis: { ...num }, yAxis: { ...num }, series: lists.map((data, i) => ({ type, name: "AB"[i], data })) });
const button = (h: Harness, r: string): HTMLButtonElement => role(h.root, r) as HTMLButtonElement;
const kind = async (h: Harness, value: string): Promise<void> => {
	const list = Array.from(h.root.querySelectorAll<HTMLSelectElement>('[data-role="chart-modal"] select')).find((s) => Array.from(s.options).some((o) => o.value === "bubble"));
	if (!list) throw new Error("no list of kinds");
	list.value = value;
	list.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
};
const circles = (h: Harness, id: string): unknown[] => series(h, id).map((s) => (s.data as Rec[]).map((d) => (d.symbol === "none" ? null : d.symbolSize)));
const note = (h: Harness): HTMLElement => role(h.root, "chart-data-note") as HTMLElement;

async function bubbles(...lists: unknown[][]): Promise<Harness> {
	const h = await openDeck([plot("b", "scatter", ...lists)]);
	await openChart(h, "b");
	await kind(h, "bubble");
	await tab(h, "data");
	return h;
}

afterEach(closeAll);

describe("C05 the chart window with a bubble chart", () => {
	it("C05 picking the kind and going back is two undo steps, and nothing is lost", async () => {
		const h = await openDeck([plot("b", "scatter", [[1, 2], [3, 4]])]);
		await openChart(h, "b");
		const before = JSON.stringify(optionOf(h, "b"));
		await kind(h, "bubble");
		expect(series(h, "b")[0]?.data).toMatchObject([{ value: [1, 2, 1] }, { value: [3, 4, 1] }]);
		await kind(h, "scatter");
		expect(steps(h)).toBe(2);
		expect(JSON.stringify(optionOf(h, "b"))).toBe(before);
	});

	it("C05 the largest bubble of a new chart is a quarter of the shorter side of its plot area, as in PowerPoint", async () => {
		const h = await openDeck([{ ...plot("b", "scatter", [[1, 2]]), w: 600, h: 330 }]);
		await openChart(h, "b");
		await kind(h, "bubble");
		expect(circles(h, "b")).toEqual([[50]]);
	});

	it("C05 three columns for each series; the ones for X and the size say what they are", async () => {
		const h = await bubbles([[1, 2], [3, 4]], [[5, 6]]);
		expect(shown(h)).toEqual([["", "A", "", "", "B", ""], ["1", "2", "1", "5", "6", "1"], ["3", "4", "1", "", "", ""]]);
		expect([0, 1, 2, 3, 4, 5].map((c) => [cell(h, 0, c).readOnly, cell(h, 0, c).placeholder])).toEqual([[true, "X"], [false, "數列 1"], [true, "大小"], [true, "X"], [false, "數列 2"], [true, "大小"]]);
		expect([cell(h, 0, 3), cell(h, 0, 5), cell(h, 2, 2), cell(h, 1, 5)].map((n) => n.getAttribute("aria-label"))).toEqual(["系列 2 的 X", "系列 2 的大小", "第 2 點，系列 1 的大小", "第 1 點，系列 2 的大小"]);
		expect(button(h, "chart-x-apart").hidden).toBe(true);
	});

	it("C05 typing a size changes the circles at once, in one undo step", async () => {
		const h = await bubbles([[1, 2], [3, 4]]);
		const [[full]] = circles(h, "b") as [[number]];
		await put(h, 1, 2, "4");
		expect(circles(h, "b")).toEqual([[full, full / 2]]);
		// The first one is picking the kind
		expect(steps(h)).toBe(2);
	});

	it("C05 a size of 0 or below, or none, is said below the table and marked in its cell", async () => {
		const h = await bubbles([[1, 2], [3, 4], [5, 6]]);
		expect(note(h).hidden).toBe(true);
		await put(h, 1, 2, "-4");
		await put(h, 3, 2, "");
		expect(circles(h, "b")[0]).toMatchObject([null, expect.any(Number), null]);
		expect([note(h).hidden, note(h).textContent]).toEqual([false, "有 2 顆泡泡沒有畫出來：大小要大於 0（框起來的格子）。"]);
		expect([1, 2, 3].map((r) => cell(h, r, 2).classList.contains("dje-chart-off"))).toEqual([true, false, true]);
		await put(h, 1, 2, "4");
		await put(h, 3, 2, "1");
		expect([note(h).hidden, cell(h, 1, 2).classList.contains("dje-chart-off")]).toEqual([true, false]);
	});

	it("C05 circles written by hand: the page says that they do not follow the sizes", async () => {
		const h = await openDeck([plot("b", "scatter", [[1, 2, 100], [3, 4, 25]])]);
		await openData(h, "b");
		expect(note(h).textContent).toBe("圓的大小是手寫的，改這裡的大小不會變；到「視覺編輯」設定泡泡大小就會跟著。");
	});

	it("C05 a range copied from a spreadsheet goes in", async () => {
		const h = await bubbles([[1, 2]]);
		paste(h, 1, 0, "1\t10\t100\t7\t70\t25\n2\t20\t25\t8\t80\t0");
		await settle(h);
		expect(shown(h).slice(1)).toEqual([["1", "10", "100", "7", "70", "25"], ["2", "20", "25", "8", "80", "0"]]);
		const [[full]] = circles(h, "b") as [[number]];
		expect(circles(h, "b")).toEqual([[full, full / 2], [full / 2, null]]);
	});

	it("C05 a new series goes behind all three columns of the one that is selected, and one is deleted whole", async () => {
		const h = await bubbles([[1, 2]], [[5, 6]]);
		cell(h, 1, 1).focus();
		click(button(h, "chart-col-add"));
		await settle(h);
		expect(shown(h)[0]).toEqual(["", "A", "", "", "數列 3", "", "", "B", ""]);
		expect((h.root.ownerDocument.activeElement as HTMLInputElement).value).toBe("數列 3");
		expect(button(h, "chart-col-del").title).toBe("刪除點選的那個系列（X、Y、大小三欄）");
		click(button(h, "chart-col-del"));
		await settle(h);
		expect(shown(h)[0]).toEqual(["", "A", "", "", "B", ""]);
	});

	it("C05 the last series stays", async () => {
		const h = await bubbles([[1, 2]]);
		cell(h, 1, 1).focus();
		expect([button(h, "chart-col-del").disabled, button(h, "chart-col-del").title]).toEqual([true, "至少要留一欄"]);
	});
});
