// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { KIND_NAMES, NO_TABLE } from "../../src/core/model/chart-table";
import { EN } from "../../src/editor/i18n/en";
import { at, cell, cells, chart, click, closeAll, openData, openDeck, optionOf, press, put, role, series, settle, shown, steps, tab } from "./chart-data-helpers";
import { isOpen, openChart } from "./chart-helpers";

/* C03: the data page of the chart window: what it shows, rows and columns, charts without a table, big ones. */
afterEach(closeAll);

const button = (h: { root: HTMLElement }, r: string): HTMLButtonElement => role(h.root, r) as HTMLButtonElement;

describe("C03 the data page", () => {
	it("C03 stands between the visual page and the JSON, and the window opens on the visual page as before", async () => {
		const h = await openDeck();
		await openChart(h, "c2");
		const tabs = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="chart-tab"]'));
		expect(tabs.map((t) => [t.dataset.tab, t.textContent, t.getAttribute("aria-selected")])).toEqual([["vis", "視覺編輯", "true"], ["data", "資料", "false"], ["json", "option JSON", "false"]]);
		expect(cells(h)).toHaveLength(0);
		await tab(h, "data");
		expect(role(h.root, "chart-data")?.hidden).toBe(false);
		expect(button(h, "chart-apply").disabled).toBe(true);
		expect(button(h, "chart-apply").title).toContain("資料");
	});

	it("C03 shows the chart as a table: names on top, categories at the left", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		expect(shown(h)).toEqual([["", "A", "B"], ["a", "1", "3"], ["b", "2", "2"], ["c", "3", "1"]]);
		await openData(h, "c3");
		expect(shown(h)).toEqual([["", ""], ["Apple", "3"], ["Pear", "2"]]);
	});

	it("C03 every box has a name that says which cell it is, in both languages", async () => {
		for (const [lang, want] of [["zh", ["類別 1", "系列 1 的名稱", "a，A"]], ["en", ["Category 1", "Name of series 1", "a, A"]]] as const) {
			const h = await openDeck([], lang);
			await openData(h, "c2");
			expect([cell(h, 1, 0), cell(h, 0, 1), cell(h, 1, 1)].map((n) => n.getAttribute("aria-label"))).toEqual(want);
			for (const n of cells(h)) expect(n.getAttribute("aria-label")).toBeTruthy();
			if (lang === "en") expect(role(h.root, "chart-data")?.textContent).not.toMatch(/[㐀-鿿]/);
		}
	});

	it("C03 every reason and every name of a kind has English words", () => {
		for (const s of [...Object.values(NO_TABLE), ...Object.values(KIND_NAMES)]) expect(EN[s], s).toBeTruthy();
	});

	it("C03 the first row and the first column stay in view, and the table scrolls by itself", () => {
		const css = readFileSync("src/editor/editor.css", "utf8");
		expect(/\.dje-chart-grid \{[^}]*overflow: auto;/.test(css)).toBe(true);
		expect(/\.dje-chart-grid thead th \{[^}]*position: sticky;/.test(css)).toBe(true);
		expect(/\.dje-chart-grid tbody th \{[^}]*position: sticky;/.test(css)).toBe(true);
	});
});

describe("C03 a change is drawn at once and is one undo step", () => {
	it("C03 a number, a category and a name", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 2, 1, "7.5");
		await put(h, 1, 0, "Jan");
		await put(h, 0, 2, "West");
		expect(series(h, "c2").map((s) => [s.name, s.data])).toEqual([["A", [1, 7.5, 3]], ["West", [3, 2, 1]]]);
		expect(optionOf(h, "c2").legend).toEqual({ top: 4, data: ["A", "West"] });
		expect(series(h, "c2")[0]?.markLine).toEqual({ data: [{ yAxis: 2 }] });
		await tab(h, "vis");
		expect(h.root.querySelector(".dje-chart-vis")?.textContent).toContain("West");
		expect(steps(h)).toBe(3);
	});

	it("C03 undo and redo show in the table, and the cell keeps the focus", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		await put(h, 1, 1, "9");
		cell(h, 1, 1).focus();
		press(h, "z", { metaKey: true });
		expect([cell(h, 1, 1).value, at(h)]).toEqual(["1", "1,1"]);
		press(h, "z", { metaKey: true, shiftKey: true });
		expect([cell(h, 1, 1).value, at(h)]).toEqual(["9", "1,1"]);
	});

	it("C03 the box itself stays in the page when the table is drawn again", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const n = cell(h, 2, 2);
		n.focus();
		await settle(h);
		click(button(h, "chart-row-add"));
		await settle(h);
		expect(n.isConnected).toBe(true);
	});

	it("C03 the table follows a change made elsewhere, down to a chart without a table", async () => {
		const h = await openDeck();
		await openData(h, "c1");
		(optionOf(h, "c1").series as unknown[])[0] = { type: "bar", data: [[1, 2]] };
		await h.ed.render();
		expect(cells(h)).toHaveLength(0);
		expect(role(h.root, "chart-data-why")?.textContent).toContain("一個點有好幾個數字");
	});
});

describe("C03 rows and columns come and go", () => {
	it("C03 a row goes in below the cell last used and gets the focus; each press is one step", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 1, 2).focus();
		click(button(h, "chart-row-add"));
		await settle(h);
		expect(shown(h)).toEqual([["", "A", "B"], ["a", "1", "3"], ["", "", ""], ["b", "2", "2"], ["c", "3", "1"]]);
		expect(at(h)).toBe("2,0");
		click(button(h, "chart-row-del"));
		await settle(h);
		expect(shown(h)).toHaveLength(4);
		expect(steps(h)).toBe(2);
	});

	it("C03 without a cell used, a row and a column go to the end", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		click(button(h, "chart-row-add"));
		click(button(h, "chart-col-add"));
		await settle(h);
		expect([shown(h)[0], at(h)]).toEqual([["", "A", "B", "數列 3"], "0,3"]);
		expect(shown(h)).toHaveLength(5);
	});

	it("C03 a new series is drawn like the one before it, in a colour of its own", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 1, 2).focus();
		click(button(h, "chart-col-add"));
		await settle(h);
		expect(series(h, "c2")[2]).toEqual({ type: "line", name: "數列 3", data: [null, null, null], lineStyle: { width: 3 } });
		expect(optionOf(h, "c2").legend).toEqual({ top: 4, data: ["A", "B", "數列 3"] });
	});

	it("C03 a deleted series is gone from the legend and from the visual page", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		cell(h, 0, 1).focus();
		click(button(h, "chart-col-del"));
		await settle(h);
		expect([series(h, "c2").length, optionOf(h, "c2").legend]).toEqual([1, { top: 4, data: ["B"] }]);
		await tab(h, "vis");
		expect(Array.from(h.root.querySelectorAll(".dje-chart-rowname"), (n) => n.textContent)).toEqual(expect.not.arrayContaining(["A"]));
	});

	it("C03 the last row and the last column cannot be deleted, and the buttons say why", async () => {
		const h = await openDeck([chart("one", { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", data: [1] }] })]);
		await openData(h, "one");
		cell(h, 1, 1).focus();
		await settle(h);
		for (const r of ["chart-row-del", "chart-col-del"]) {
			expect(button(h, r).disabled).toBe(true);
			expect(button(h, r).title).toContain("至少要留");
		}
		await openData(h, "c3");
		/* A browser takes the focus off a page that is hidden; happy-dom leaves it on the cell. */
		cell(h, 1, 1).blur();
		cell(h, 1, 1).focus();
		await settle(h);
		expect([button(h, "chart-col-add").disabled, button(h, "chart-col-del").disabled, button(h, "chart-row-del").disabled]).toEqual([true, true, false]);
	});

	it("C03 undoing an added row hands the focus on, so that Backspace does not reach the slide", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		click(button(h, "chart-row-add"));
		await settle(h);
		expect(at(h)).toBe("4,0");
		press(h, "z", { metaKey: true });
		await settle(h);
		expect([shown(h).length, at(h)]).toEqual([4, "3,0"]);
		(optionOf(h, "c2").series as unknown[]).length = 0;
		await h.ed.render();
		expect(at(h)).toBe("chart-data-json");
		press(h, "Backspace");
		press(h, "ArrowLeft");
		expect(h.ed.deck.pages[0]?.elements.find((e) => e.id === "c2")).toMatchObject({ x: 100 });
	});

	it("C03 nothing is deleted before a cell was used", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		expect([button(h, "chart-row-del").disabled, button(h, "chart-col-del").disabled]).toEqual([true, true]);
		expect(button(h, "chart-row-del").title).toContain("先點一格");
	});
});

describe("C03 a chart without a table", () => {
	it("C03 says why and leads to the JSON; nothing of a table is shown", async () => {
		const h = await openDeck([chart("mp", { series: [{ type: "map", map: "x", data: [] }] }), chart("ds", { dataset: { source: [] }, xAxis: { type: "category" }, yAxis: {}, series: [{ type: "bar" }] })]);
		await openData(h, "ds");
		expect(role(h.root, "chart-data-why")?.textContent).toBe("這張圖的資料放不進表格：資料集中寫在 dataset 裡，不在各系列裡。請到「option JSON」分頁改。");
		await openData(h, "mp");
		expect(role(h.root, "chart-data-why")?.textContent).toContain("「地圖」的資料不是一格一個數字");
		expect(cells(h)).toHaveLength(0);
		expect(button(h, "chart-row-add").closest("[hidden]")).not.toBeNull();
		click(button(h, "chart-data-json"));
		await settle(h);
		expect(role(h.root, "chart-area")?.closest("[hidden]")).toBeNull();
		await openData(h, "c2");
		expect(role(h.root, "chart-data-why")?.hidden).toBe(true);
		expect(cells(h).length).toBeGreaterThan(0);
	});
});

describe("C03 a chart with much data", () => {
	const ROWS = 500;
	const big = () => chart("big", { xAxis: { type: "category", data: Array.from({ length: ROWS }, (_, i) => `c${String(i + 1)}`) }, yAxis: {}, series: Array.from({ length: 30 }, (_, k) => ({ type: "line", name: `s${String(k + 1)}`, data: Array.from({ length: ROWS }, (_x, i) => i * 100 + k) })) });

	it("C03 only the cells in view are in the page, and scrolling brings the others", async () => {
		const h = await openDeck([big()]);
		await openData(h, "big");
		expect(cells(h).length).toBeLessThan(700);
		const grid = role(h.root, "chart-grid") as HTMLElement;
		expect(grid.querySelector("table")?.getAttribute("aria-rowcount")).toBe(String(ROWS + 1));
		grid.scrollTop = 10_000;
		grid.scrollLeft = 1200;
		grid.dispatchEvent(new Event("scroll"));
		const rows = [...new Set(cells(h).map((n) => Number(n.dataset.r)))];
		expect(rows).toContain(0);
		expect(Math.max(...rows)).toBeGreaterThan(380);
		expect(cell(h, 400, 16).value).toBe("39915");
		expect(cells(h).length).toBeLessThan(700);
	});

	it("C03 the cell being typed in stays while the table is scrolled away from it", async () => {
		const h = await openDeck([big()]);
		await openData(h, "big");
		const n = cell(h, 2, 1);
		n.focus();
		n.value = "77";
		n.dispatchEvent(new InputEvent("input", { bubbles: true }));
		const grid = role(h.root, "chart-grid") as HTMLElement;
		grid.scrollTop = 10_000;
		grid.dispatchEvent(new Event("scroll"));
		expect([n.isConnected, n.value, at(h)]).toEqual([true, "77", "2,1"]);
	});

	it("C03 the keys reach a cell that was not in the page", async () => {
		const h = await openDeck([big()]);
		await openData(h, "big");
		const last = Math.max(...cells(h).map((n) => Number(n.dataset.r)));
		cell(h, last, 1).focus();
		for (let i = 0; i < 40; i++) press(h, "Enter");
		expect(at(h)).toBe(`${String(last + 40)},1`);
		expect(isOpen(h)).toBe(true);
	});
});
