/* Shared by the C02 editor tests: a deck with a few charts (a column chart, a line chart with settings
 * written by hand, a pie, a native one, one the panel does not cover) and ways to work the chart window
 * the way a person does. */
import { open as openWith, cleanUp, deckOf, type Harness, type Rec } from "./deck-helpers";
import { click, role, tick } from "./format-helpers";

export { cleanUp, click, role, tick };
export type { Harness, Rec };

const base = { type: "chart", x: 100, y: 100, w: 400, h: 300 };
/* No animation: a chart whose animation is on holds the draw until ECharts reports it finished. */
const ch = (option: Rec): Rec => ({ animation: false, ...option });
const cat = (name: string, extra: Rec = {}) => ({ type: "bar", name, data: [1, 2, 3], ...extra });

export const chartDeck = () => ({
	format: "deckjson",
	version: 1,
	title: "charts",
	lang: "zh-TW",
	stage: { w: 1280, h: 720 },
	pages: [
		{
			id: "p1",
			elements: [
				{ ...base, id: "c1", option: ch({ xAxis: { type: "category", data: ["a", "b", "c"] }, yAxis: { type: "value" }, series: [cat("S1", { itemStyle: { color: "#4D9DE0" } })], grid: { left: 44, right: 16, top: 30, bottom: 30 } }) },
				{
					...base,
					id: "c2",
					option: ch({
						title: { subtext: "hand" },
						tooltip: { trigger: "axis" },
						legend: { top: 4, data: ["A", "B"] },
						xAxis: { type: "category", data: ["a", "b", "c"] },
						yAxis: { type: "value", min: 0 },
						series: [{ type: "line", name: "A", data: [1, 2, 3], markLine: { data: [{ yAxis: 2 }] }, itemStyle: { color: "#E15554" } }, { type: "line", name: "B", data: [3, 2, 1], lineStyle: { width: 3, color: "#3BB273" } }],
					}),
				},
				{ ...base, id: "c3", option: ch({ series: [{ type: "pie", radius: ["40%", "70%"], data: [{ name: "Apple", value: 3 }, { name: "Pear", value: 2, itemStyle: { color: "#7768AE" } }] }] }) },
			],
		},
		{
			id: "p2",
			elements: [
				{ ...base, id: "n1", native: true, option: ch({ xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [cat("S1", { data: [1, 2], itemStyle: { borderRadius: 6 } })] }) },
				{ ...base, id: "n3", option: ch({ xAxis: {}, yAxis: {}, series: [{ type: "heatmap", data: [[1, 2, 3]] }] }) },
				{ ...base, id: "n5", option: ch({ xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [cat("S1", { data: [1], label: { show: true, formatter: "{c}!" } })] }) },
				{ ...base, id: "d1", option: ch({ series: [{ type: "pie", data: [{ name: "Red", value: 3 }, { name: "Blue", value: 7 }] }] }) },
				{ ...base, id: "n6", option: ch({}) },
				{ ...base, id: "m1", option: ch({ xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [cat("A", { data: [1, 2] }), cat("B", { data: [3, 4] })] }) },
			],
		},
	],
});

export const open = (lang = "zh"): Promise<Harness> => openWith({ deck: chartDeck(), lang });

/** Selects the chart (on its page) and presses "edit chart" on the content tab, as a person does. */
export async function openChart(h: Harness, id: string): Promise<void> {
	const page = h.ed.deck.pages.find((p) => p.elements.some((e) => e.id === id))?.id ?? "";
	if (h.ed.pageId !== page) {
		h.ed.openPage(page);
		await settle(h);
	}
	h.ed.setSelection([id]);
	click(role(h.root, "prop-tab", ["data-tab", "content"]));
	await settle(h);
	click(role(h.root, "chart-edit"));
	await settle(h);
}

/** Waits until the editor has drawn what was asked of it (a chart takes longer than a tick). */
export const settle = (h: Harness): Promise<void> => h.ed.render();

export const modal = (h: Harness): HTMLElement | null => role(h.root, "chart-modal");
export const isOpen = (h: Harness): boolean => !!modal(h) && !modal(h)?.hidden;
export const optionOf = (h: Harness, id: string): Rec => {
	const el = h.ed.deck.pages.flatMap((p) => p.elements).find((e) => e.id === id);
	return (el as unknown as { option: Rec }).option;
};
export const deck = (h: Harness): Rec => deckOf(h);

/** The field of the visual page with this key (section|row|type|name). */
export const field = (h: Harness, key: string): HTMLInputElement | HTMLSelectElement | HTMLButtonElement | null => {
	const all = Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="chart-field"]'));
	return all.find((n) => n.dataset.key === key) ?? null;
};
export const keys = (h: Harness): string[] => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="chart-field"]')).map((n) => n.dataset.key ?? "");

export async function tickBox(h: Harness, key: string): Promise<void> {
	const f = field(h, key) as HTMLInputElement | null;
	if (!f) throw new Error(`no field ${key}`);
	f.checked = !f.checked;
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
}

export async function type(h: Harness, key: string, value: string): Promise<void> {
	const f = field(h, key);
	if (!f) throw new Error(`no field ${key}`);
	f.value = value;
	f.dispatchEvent(new Event("input", { bubbles: true }));
	f.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
}

export async function pickColor(h: Harness, key: string, hex: string): Promise<void> {
	const f = field(h, key);
	if (!f) throw new Error(`no field ${key}`);
	click(f);
	await settle(h);
	click(role(h.root, "palette-swatch", ["data-color", hex]));
	await settle(h);
}
