/* The data page of the chart window (C03): the chart's numbers as a table, as in PowerPoint. The core says what
 * the table is (chart-table.ts) or why there is none; this draws it. What a person does in it is in
 * chart-data-actions.ts.
 *
 * Only the rows and columns in view are in the page: 500 rows of 10 series are 5,000 boxes otherwise. A cell keeps
 * its box while it stays in view, and the one used last always stays, so a draw never takes the focus or half a
 * number away. The sizes below are those of the stylesheet; nothing is measured, a draw follows each scroll. */
import { tableFor, tableOf, type ChartTable } from "../core/model/chart-table";
import { cellText, isFixed, isLastCol } from "../core/model/chart-table-edit";
import { chartTarget, formKey, optionOf, type CellAt, type ChartUi, type DataPage } from "./chart-state";
import { tr } from "./chart-visual";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { showValue } from "./typed-field";

const ROW_H = 25;
const COL_W = 76;
const FIRST_W = 96;
/** The largest the box of the table gets. */
const VIEW_W = 400;
const VIEW_H = 340;
/** A table this small is drawn whole. */
const ALL_ROWS = 40;
const ALL_COLS = 12;
const MORE_ROWS = 8;
const MORE_COLS = 2;

export function buildDataPage(ed: EditorInstance): DataPage {
	const d = ed.doc;
	const btn = (role: string, text: string): HTMLButtonElement => h(d, "button", { cls: "dje-json-btn", role, text: ed.t(text), attrs: { type: "button" } });
	const tools = { rowAdd: btn("chart-row-add", "加列"), colAdd: btn("chart-col-add", "加欄"), rowDel: btn("chart-row-del", "刪列"), colDel: btn("chart-col-del", "刪欄"), apart: btn("chart-x-apart", "X 分開") };
	const cols = h(d, "colgroup");
	const head = h(d, "tr");
	const body = h(d, "tbody");
	const table = h(d, "table", { attrs: { "aria-label": ed.t("圖表的資料") } }, [cols, h(d, "thead", {}, [head]), body]);
	const grid = h(d, "div", { cls: "dje-chart-grid", role: "chart-grid" }, [table]);
	const hint = h(d, "div", { cls: "dje-chart-note", text: ed.t("可以貼上從 Excel 複製的範圍，從點選的那一格開始填。Enter 往下、Tab 往右，清空數字就是沒有資料。") });
	const note = h(d, "div", { cls: "dje-chart-off-note", role: "chart-data-note", attrs: { hidden: "" } });
	const sheet = h(d, "div", { cls: "dje-chart-sheet" }, [h(d, "div", { cls: "dje-chart-tools" }, [tools.rowAdd, tools.colAdd, tools.rowDel, tools.colDel, tools.apart]), grid, note, hint]);
	const why = h(d, "p", { cls: "dje-chart-why", role: "chart-data-why", attrs: { hidden: "" } });
	const toJson = h(d, "button", { cls: "dje-json-btn", role: "chart-data-json", text: ed.t("到「option JSON」分頁"), attrs: { type: "button", hidden: "" } });
	const page = h(d, "div", { cls: "dje-chart-data", role: "chart-data", attrs: { hidden: "" } }, [sheet, why, toJson]);
	const data: DataPage = { page, sheet, grid, table, cols, head, body, tools, why, note, toJson, rows: new Map(), cells: new Map(), port: null, apart: null, ownX: false, at: null };
	ed.listen(grid, "scroll", () => drawGrid(ed, data));
	return data;
}

/** The numbers from 1 to `count` that are in view, with some on both sides, and `keep`. */
function inView(count: number, all: number, scroll: number, view: number, size: number, more: number, keep: number): number[] {
	const from = count <= all ? 1 : Math.max(1, Math.floor(scroll / size) + 1 - more);
	const to = count <= all ? count : Math.min(count, Math.ceil((scroll + view) / size) + more);
	const out = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
	if (keep >= 1 && keep <= count && (keep < from || keep > to)) out[keep < from ? "unshift" : "push"](keep);
	return out;
}

/** Makes `nodes` the children of `parent`. One that is there already is not moved: that would take its focus. */
function place(parent: HTMLElement, nodes: readonly HTMLElement[]): void {
	const want = new Set<Element>(nodes);
	for (const child of Array.from(parent.children)) if (!want.has(child)) child.remove();
	let at = parent.firstElementChild;
	for (const node of nodes) {
		if (node === at) at = at.nextElementSibling;
		else parent.insertBefore(node, at);
	}
}

const FIRST = { cat: "類別 {0}", items: "項目 {0}", radar: "指標 {0}", xy: "第 {0} 點的 X", pairs: "第 {0} 點的 X", bubble: "第 {0} 點的 X" } as const;

const rowName = (ed: EditorInstance, t: ChartTable, r: number): string => ed.t(FIRST[t.kind], r);
/** The number of the series a column belongs to. */
const seriesNo = (t: ChartTable, c: number): number => (t.stride ? Math.floor(c / t.stride) + 1 : c);

function colName(ed: EditorInstance, t: ChartTable, c: number): string {
	if (t.isX?.(c - 1)) return ed.t("系列 {0} 的 X", seriesNo(t, c));
	if (t.isSize?.(c - 1)) return ed.t("系列 {0} 的大小", seriesNo(t, c));
	return ed.t(t.kind === "items" ? "數值" : "數列 {0}", seriesNo(t, c));
}

function labelOf(ed: EditorInstance, t: ChartTable, r: number, c: number): string {
	if (r === 0) return c === 0 ? ed.t("表格左上角，可以從這裡貼上整張表格") : isFixed(t, r, c) ? colName(ed, t, c) : ed.t("系列 {0} 的名稱", seriesNo(t, c));
	if (c > 0 && t.isX) return ed.t("{0}，{1}", ed.t("第 {0} 點", r), cellText(t, 0, c) || colName(ed, t, c));
	return c === 0 ? rowName(ed, t, r) : ed.t("{0}，{1}", cellText(t, r, 0) || rowName(ed, t, r), cellText(t, 0, c) || colName(ed, t, c));
}

/** What stands in the empty cells of the first row that nobody can write in. */
const fixedText = (ed: EditorInstance, t: ChartTable, c: number): string => (t.isSize?.(c - 1) ? ed.t("大小") : c > 0 || t.kind === "xy" || t.stride ? "X" : "");

const keyOf = (r: number, c: number): string => `${String(r)},${String(c)}`;

function cellNode(ed: EditorInstance, data: DataPage, t: ChartTable, r: number, c: number): HTMLElement {
	const d = ed.doc;
	let box = data.cells.get(keyOf(r, c));
	if (!box) {
		box = h(d, "input", { cls: "dje-chart-cell", role: "chart-cell", attrs: { type: "text", autocomplete: "off", spellcheck: "false", "data-r": String(r), "data-c": String(c) } });
		const cell = r === 0 || c === 0 ? h(d, "th", { attrs: { scope: r === 0 ? "col" : "row" } }) : h(d, "td");
		cell.appendChild(box);
		data.cells.set(keyOf(r, c), box);
	}
	const fixed = isFixed(t, r, c);
	if (box.readOnly !== fixed) box.readOnly = fixed;
	showValue(ed, box, cellText(t, r, c));
	const label = labelOf(ed, t, r, c);
	if (box.getAttribute("aria-label") !== label) box.setAttribute("aria-label", label);
	box.classList.toggle("dje-chart-off", r > 0 && c > 0 && !!t.isOff?.(r - 1, c - 1));
	const empty = fixed ? fixedText(ed, t, c) : r === 0 ? colName(ed, t, c) : c === 0 ? rowName(ed, t, r) : "";
	if (box.placeholder !== empty) box.placeholder = empty;
	return box.parentElement as HTMLElement;
}

/** The columns to draw, from the left: a number is a column of the table, an object the width of those left out there. */
type Slot = number | { gap: number };

function slots(shown: readonly number[], count: number): Slot[] {
	const out: Slot[] = [];
	let next = 1;
	for (const n of [...shown, count + 1]) {
		if (n > next) out.push({ gap: n - next });
		if (n <= count) out.push(n);
		next = n + 1;
	}
	return out;
}

function rowNode(ed: EditorInstance, data: DataPage, t: ChartTable, r: number, cols: readonly Slot[]): HTMLElement {
	let tr_ = r === 0 ? data.head : data.rows.get(r);
	if (!tr_) data.rows.set(r, (tr_ = h(ed.doc, "tr")));
	tr_.setAttribute("aria-rowindex", String(r + 1));
	const gap = (): HTMLElement => h(ed.doc, r === 0 ? "th" : "td", { attrs: { "aria-hidden": "true" } });
	place(tr_, [cellNode(ed, data, t, r, 0), ...cols.map((c) => (typeof c === "number" ? cellNode(ed, data, t, r, c) : gap()))]);
	return tr_;
}

/** Forgets what left the page, so that the maps do not grow with every scroll. */
function forget(data: DataPage): void {
	for (const [r, node] of data.rows) if (!node.isConnected) data.rows.delete(r);
	for (const [key, box] of data.cells) if (!box.isConnected) data.cells.delete(key);
}

function drawGrid(ed: EditorInstance, data: DataPage): void {
	const t = data.port;
	if (!t) return;
	const d = ed.doc;
	const { grid, at } = data;
	const cols = slots(inView(t.cols, ALL_COLS, grid.scrollLeft, VIEW_W, COL_W, MORE_COLS, at?.c ?? 0), t.cols);
	const rows = slots(inView(t.rows, ALL_ROWS, grid.scrollTop, VIEW_H, ROW_H, MORE_ROWS, at?.r ?? 0), t.rows);
	const col = (w: number): HTMLElement => {
		const node = h(d, "col");
		node.style.width = `${String(w)}px`;
		return node;
	};
	data.cols.replaceChildren(col(FIRST_W), ...cols.map((c) => col(typeof c === "number" ? COL_W : c.gap * COL_W)));
	data.table.style.width = `${String(FIRST_W + t.cols * COL_W)}px`;
	data.table.setAttribute("aria-rowcount", String(t.rows + 1));
	data.table.setAttribute("aria-colcount", String(t.cols + 1));
	const gap = (n: number): HTMLElement => {
		const cell = h(d, "td", { attrs: { colspan: String(cols.length + 1) } });
		cell.style.height = `${String(n * ROW_H)}px`;
		return h(d, "tr", { attrs: { "aria-hidden": "true" } }, [cell]);
	};
	rowNode(ed, data, t, 0, cols);
	place(data.body, rows.map((r) => (typeof r === "number" ? rowNode(ed, data, t, r, cols) : gap(r.gap))));
	forget(data);
}

function setTool(ed: EditorInstance, button: HTMLButtonElement, title: string, on: boolean): void {
	button.disabled = !on;
	button.title = ed.t(title);
}

/** Which of the buttons work now, and why not. */
export function syncTools(ed: EditorInstance, data: DataPage): void {
	const { port: t, at, tools } = data;
	if (!t) return;
	setTool(ed, tools.rowAdd, "在點選的那一列下面加一列；沒有點選時加在最後", true);
	setTool(ed, tools.colAdd, t.fixedCols ? "這種圖只有一欄數值" : "在點選的那一欄右邊加一欄；沒有點選時加在最後", !t.fixedCols);
	const row = t.rows <= 1 ? "至少要留一列" : at?.r ? "" : "先點一格，再刪它那一列";
	setTool(ed, tools.rowDel, row || "刪除點選的那一列", row === "");
	const col = t.fixedCols ? "這種圖只有一欄數值" : isLastCol(t) ? "至少要留一欄" : at?.c ? "" : "先點一格，再刪它那一欄";
	setTool(ed, tools.colDel, col || (t.kind === "bubble" ? "刪除點選的那個系列（X、Y、大小三欄）" : t.isX ? "刪除點選的那個系列（X 和 Y 兩欄）" : "刪除點選的那一欄"), col === "");
	tools.apart.hidden = t.kind !== "xy" && t.kind !== "pairs";
	tools.apart.setAttribute("aria-pressed", String(t.kind === "pairs"));
	setTool(ed, tools.apart, data.ownX ? "各系列的 X 不一樣，所以各有一欄 X" : t.kind === "pairs" ? "各系列的 X 相同，可以改回共用一欄 X" : "讓每個系列有自己的一欄 X", !data.ownX);
}

/** Says which numbers of a bubble chart the canvas does not show, and which ones of a radar chart it shows outside. */
function drawNote(ed: EditorInstance, { note }: DataPage, t: ChartTable): void {
	const lines = [
		...(t.undrawn ? [ed.t("有 {0} 顆泡泡沒有畫出來：大小要大於 0（框起來的格子）。", t.undrawn)] : []),
		...(t.beyond ? [ed.t("有 {0} 個數字超出最大值或最小值（框起來的格子），會畫到雷達外面。到「視覺編輯」改最大值。", t.beyond)] : []),
		...(t.follows === false ? [ed.t("圓的大小是手寫的，改這裡的大小不會變；到「視覺編輯」設定泡泡大小就會跟著。")] : []),
	];
	note.hidden = !lines.length;
	note.textContent = lines.join("\n");
}

/** Draws the page again from the chart the window is for. A cell that has the focus and is gone (an added row was
 *  undone) hands it to the nearest one: with the focus nowhere the next Backspace would delete the chart. */
export function drawData(ed: EditorInstance, ui: ChartUi): void {
	const el = chartTarget(ed, ui);
	const { data } = ui;
	if (!el) return;
	ui.key = formKey(el);
	const found = tableFor(optionOf(el), data.apart === el.id);
	const t = "table" in found ? found.table : null;
	const had = data.grid.contains(ed.viewDoc.activeElement);
	data.port = t;
	data.ownX = t?.kind === "pairs" && "reason" in tableOf(optionOf(el));
	if (t) data.apart = t.kind === "pairs" ? el.id : null;
	if (!t) data.at = null;
	else if (data.at && (data.at.r > t.rows || data.at.c > t.cols)) data.at = had ? { r: Math.min(data.at.r, t.rows), c: Math.min(data.at.c, t.cols) } : null;
	data.sheet.hidden = !t;
	data.why.hidden = data.toJson.hidden = !!t;
	if ("reason" in found) {
		data.why.textContent = ed.t("這張圖的資料放不進表格：{0}。請到「option JSON」分頁改。", tr(ed, found.reason));
		data.head.replaceChildren();
		data.body.replaceChildren();
		forget(data);
		if (had) data.toJson.focus({ preventScroll: true });
		return;
	}
	drawGrid(ed, data);
	if (t) drawNote(ed, data, t);
	syncTools(ed, data);
	if (had && !data.grid.contains(ed.viewDoc.activeElement)) goTo(ed, data, data.at ?? { r: 0, c: 0 });
}

/** How far a box scrolls so that `from`..`from + size` shows beside what stays in view (`fixed`). */
function reach(scroll: number, view: number, fixed: number, from: number, size: number): number {
	if (from < scroll) return from;
	return Math.max(scroll, from + size - (view - fixed));
}

/** Puts the focus into a cell, in view and with its text selected. */
export function goTo(ed: EditorInstance, data: DataPage, at: CellAt): void {
	const { grid } = data;
	if (at.r > 0) grid.scrollTop = reach(grid.scrollTop, grid.clientHeight || VIEW_H, ROW_H, (at.r - 1) * ROW_H, ROW_H);
	if (at.c > 0) grid.scrollLeft = reach(grid.scrollLeft, grid.clientWidth || VIEW_W, FIRST_W, (at.c - 1) * COL_W, COL_W);
	data.at = at;
	drawGrid(ed, data);
	const box = data.cells.get(keyOf(at.r, at.c));
	box?.focus({ preventScroll: true });
	box?.select();
	syncTools(ed, data);
}
