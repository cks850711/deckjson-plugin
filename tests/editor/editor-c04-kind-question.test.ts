// @vitest-environment happy-dom
/* C04: the question of the chart window before a chart changes its kind and loses something. */
import { afterEach, describe, expect, it } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { chart, series, steps, type Rec } from "./chart-data-helpers";
import { openChart, optionOf, settle, type Harness } from "./chart-helpers";

const num = { type: "value" };
const nations = chart("s", { xAxis: { ...num, name: "GDP", max: 40000 }, yAxis: { ...num }, series: [{ type: "scatter", name: "S", data: [[28604, 77, 17096869, "Australia"], [31163, 77.4, 27662440, "Canada"]] }] });
const list = (h: Harness): HTMLSelectElement => {
	const found = Array.from(h.root.querySelectorAll<HTMLSelectElement>('[data-role="chart-modal"] select')).find((s) => Array.from(s.options).some((o) => o.value === "scatter"));
	if (!found) throw new Error("no list of kinds");
	return found;
};
const pick = async (h: Harness, value: string): Promise<void> => {
	const select = list(h);
	select.value = value;
	select.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
};

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
});
async function openDeck(lang: "zh" | "en", answers: boolean[]): Promise<Harness> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const asked: string[] = [];
	const confirm = (q: string): Promise<boolean> => {
		asked.push(q);
		return Promise.resolve(answers.shift() ?? false);
	};
	const ed = await mount(root, { deck: { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [structuredClone(nations)] }] }, lang, idPrefix: "t", zoom: 1, services: { confirm } });
	opened.push(ed);
	return { ed, root, asked, answers } as unknown as Harness;
}

describe("C04 the question before the kind changes", () => {
	it("C04 it says what gets lost; No leaves everything as it was, Yes is one undo step", async () => {
		const h = await openDeck("zh", [false, true]);
		await openChart(h, "s");
		const before = JSON.stringify(optionOf(h, "s"));
		await pick(h, "radar");
		expect(h.asked).toEqual(["換成雷達圖後，這些會不見：\n・每個點第 4 欄起的資料，例如「Australia」\n・座標軸的名稱：GDP\n・座標軸的最小值、最大值\n要繼續嗎？"]);
		expect([JSON.stringify(optionOf(h, "s")), steps(h), list(h).value]).toEqual([before, 0, "scatter"]);
		await pick(h, "bubble");
		expect(h.asked[1]).toBe("換成泡泡圖後，這些會不見：\n・每個點第 4 欄起的資料，例如「Australia」\n要繼續嗎？");
		expect((series(h, "s")[0] as Rec).data).toMatchObject([{ value: [28604, 77, 17096869] }, { value: [31163, 77.4, 27662440] }]);
		expect(steps(h)).toBe(1);
		h.ed.undo();
		await settle(h);
		expect(JSON.stringify(optionOf(h, "s"))).toBe(before);
	});

	it("C04 the same in English", async () => {
		const h = await openDeck("en", []);
		await openChart(h, "s");
		await pick(h, "radar");
		expect(h.asked).toEqual(["Changing the chart type to Radar removes:\n• The data of each point from column 4 on, such as “Australia”\n• Axis titles: GDP\n• The minimum and maximum of an axis\nContinue?"]);
	});
});
