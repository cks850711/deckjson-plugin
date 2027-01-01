// @vitest-environment happy-dom
/* X20: with "Export as native chart" ticked, the content tab of a chart lists the settings PowerPoint will not keep. */
import { describe, expect, it } from "vitest";
import { cleanUp, open as openDeck, type Harness, type Rec } from "./deck-helpers";
/* After the editor itself: its modules import one another, and this one cannot be the first to load. */
import { mutate } from "../../src/editor/props-layout";
import { optionOf, settle } from "./chart-helpers";
import { click, role } from "./format-helpers";
import { chinese } from "./i18n-helpers";

cleanUp();

const cat = { type: "category", data: ["a", "b"] };
const plain: Rec = { animation: false, xAxis: cat, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] };
const some: Rec = { ...plain, series: [{ type: "bar", data: [1, 2], itemStyle: { borderRadius: 6 }, markLine: { data: [] } }] };
const many: Rec = {
	...plain,
	title: { text: "T", subtext: "S" },
	textStyle: { fontSize: 20 },
	yAxis: { position: "right", axisLabel: { formatter: "{value} %" } },
	series: [{ type: "bar", data: [1, 2], barGap: "10%", showBackground: true, itemStyle: { borderRadius: 6, opacity: 0.5 } }],
};
const deck = (): Rec => ({
	format: "deckjson", version: 1, stage: { w: 1280, h: 720 },
	pages: [{ id: "p1", elements: Object.entries({ plain, some, many, png: some, rose: { series: [{ type: "sankey", data: [] }] } }).map(([id, option]) => ({ id, type: "chart", x: 10, y: 10, w: 300, h: 200, option: JSON.parse(JSON.stringify(option)) as Rec, ...(id === "png" ? {} : { native: true }) })) }],
});

async function select(h: Harness, id: string): Promise<void> {
	h.ed.setSelection([id]);
	click(role(h.root, "prop-tab", ["data-tab", "content"]));
	await settle(h);
}
const box = (h: Harness): HTMLElement | null => role(h.root, "chart-losses");
/** The lines of the list, or null when there is none to see. */
const lines = (h: Harness): string[] | null => {
	const n = box(h);
	return !n || n.hidden ? null : Array.from(n.querySelectorAll('[data-role="chart-loss"]')).map((l) => l.textContent ?? "");
};
const fold = (h: Harness): HTMLDetailsElement | null => box(h)?.querySelector("details") ?? null;

async function setNative(h: Harness, on: boolean): Promise<void> {
	const tick = role<HTMLInputElement>(h.root, "chart-native") as HTMLInputElement;
	tick.checked = on;
	tick.dispatchEvent(new Event("change", { bubbles: true }));
	await settle(h);
}

describe("X20 the list of settings PowerPoint will not keep", () => {
	it("X20 names each of them on a line of its own, right below the note", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		await select(h, "some");
		expect(lines(h)).toEqual(["標示線、標示區域與標示點", "長條、扇形的圓角"]);
		expect(box(h)?.textContent).toContain("PowerPoint 不會保留");
		expect(box(h)?.previousElementSibling?.textContent).toContain("匯出為原生圖表，在 PowerPoint 裡可以改資料");
		expect(fold(h)).toBeNull();
	});

	it("X20 is not there when everything is kept, when the chart goes out as a picture, and for a chart that cannot be native", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		for (const id of ["plain", "png", "rose"]) {
			await select(h, id);
			expect(lines(h), id).toBeNull();
		}
	});

	it("X20 follows the tick, and undoing it", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		await select(h, "png");
		await setNative(h, true);
		expect(lines(h)).toHaveLength(2);
		await setNative(h, false);
		expect(lines(h)).toBeNull();
		h.ed.undo();
		await settle(h);
		expect(lines(h)).toHaveLength(2);
	});

	it("X20 follows changes of the chart, and undoing them", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		await select(h, "some");
		mutate(h.ed, () => {
			delete ((optionOf(h, "some").series as Rec[])[0] as Rec).markLine;
		});
		await settle(h);
		expect(lines(h)).toEqual(["長條、扇形的圓角"]);
		mutate(h.ed, () => {
			delete ((optionOf(h, "some").series as Rec[])[0] as Rec).itemStyle;
		});
		await settle(h);
		expect(lines(h)).toBeNull();
		h.ed.undo();
		h.ed.undo();
		await settle(h);
		expect(lines(h)).toHaveLength(2);
	});

	it("X20 more than six are folded behind their number, and stay open once opened", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		await select(h, "many");
		const n = lines(h)?.length ?? 0;
		expect(n).toBeGreaterThan(6);
		expect(fold(h)?.open).toBe(false);
		expect(fold(h)?.querySelector("summary")?.textContent).toContain(String(n));
		(fold(h) as HTMLDetailsElement).open = true;
		mutate(h.ed, () => {
			optionOf(h, "many").graphic = [{}];
		});
		await settle(h);
		expect(lines(h)).toHaveLength(n + 1);
		expect(fold(h)?.open).toBe(true);
	});

	it("X20 is in English in the English interface", async () => {
		const h = await openDeck({ deck: deck(), lang: "en" });
		for (const id of ["some", "many"]) {
			await select(h, id);
			expect(lines(h)?.length, id).toBeGreaterThan(1);
			expect(chinese(box(h) as HTMLElement), id).toEqual([]);
		}
	});
});
