/* The chart window (C02): a floating panel over the editor with no dark layer, so the slide and the
 * properties panel stay usable while it is open. It has three pages: the visual edit page (chart-visual.ts
 * draws it, chart-actions.ts handles it), the data page (C03: chart-data.ts and chart-data-actions.ts) and the
 * option JSON page (chart-json.ts). Built the first time it is opened and kept, hidden, after that.
 *
 * It is for one chart, remembered as a page id and an element id; selecting something else does not move
 * it, changing the page closes it. It follows the deck: when the chart's option was changed another way
 * (undo) the page that is open is drawn again; when the chart or its page is gone the window closes. */
import { h, setSign } from "./dom";
import type { EditorInstance } from "./instance";
import { attachPanelDrag, dockPanel, keepPanelInFrame } from "./panel-drag";
import { fieldChanged, pageClicked } from "./chart-actions";
import { buildDataPage, drawData } from "./chart-data";
import { attachData, cellChanged, leaveCell, toolPressed } from "./chart-data-actions";
import { chartTarget, chartUis, formKey, type ChartTab, type ChartUi } from "./chart-state";
import { syncCode } from "./palette";
import { drawVisual } from "./chart-visual";
import { applyJson, buildJsonPage, importMap, readJsonPage, writeMapList } from "./chart-json";
import { isElement, isInput, isSelect } from "./realm";
import { listenTyped, typedUnfinished } from "./typed-field";

export { chartOpen } from "./chart-state";

const MOVED = "dje-chart-moved";
/** What the tooltip of "Apply" says: only the JSON waits for it. */
const APPLY: Readonly<Record<ChartTab, string>> = {
	vis: "視覺編輯的改動已即時反映在畫布上，不需要按套用",
	data: "資料的改動已即時反映在畫布上，不需要按套用",
	json: "寫入並重繪，面板留著繼續改",
};

function setTab(ed: EditorInstance, ui: ChartUi, tab: ChartTab): void {
	const from = ui.tab;
	ui.tab = tab;
	ui.palette = null;
	for (const t of ["vis", "data", "json"] as const) {
		const on = t === tab;
		ui.tabs[t].classList.toggle("dje-on", on);
		if (on) ui.tabs[t].dataset.on = "true";
		else delete ui.tabs[t].dataset.on;
		ui.tabs[t].setAttribute("aria-selected", String(on));
	}
	ui.vis.hidden = tab !== "vis";
	ui.data.page.hidden = tab !== "data";
	ui.json.hidden = tab !== "json";
	ui.apply.disabled = tab !== "json";
	ui.apply.title = ed.t(APPLY[tab]);
	if (tab === "vis") {
		drawVisual(ed, ui);
		/* back from another tab the page starts at the top again (K62) */
		if (from !== "vis") ui.vis.scrollTop = 0;
	} else if (tab === "data") drawData(ed, ui);
	else readJsonPage(ed, ui);
}

const tabOf = (node: HTMLElement): ChartTab => (node.dataset.tab === "json" || node.dataset.tab === "data" ? node.dataset.tab : "vis");

/** Closes the window; false when it was not open. */
export function closeChart(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	ui.modal.hidden = true;
	ui.target = null;
	ui.palette = null;
	return true;
}

/** Closes the window for a while. With an option typed on the JSON page and not applied it is only out of sight: what is
 *  returned brings it back as it was. Not after another page was opened; that closes the window as always. */
export function hideChart(ed: EditorInstance): (() => void) | null {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return null;
	const el = chartTarget(ed, ui);
	if (!el || ui.tab !== "json" || ui.area.value === JSON.stringify(el.option, null, 1)) {
		closeChart(ed);
		return null;
	}
	ui.modal.hidden = true;
	return () => {
		if (ui.target?.page !== ed.pageId || !chartTarget(ed, ui)) return;
		ui.modal.hidden = false;
		dock(ed, ui);
	};
}

/** Escape: takes an open palette away or leaves the cell of the data table first, then closes the window when the
 *  focus is in it; false otherwise. */
export function chartEscape(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	if (ui.palette !== null) {
		ui.palette = null;
		drawVisual(ed, ui);
		return true;
	}
	if (leaveCell(ed, ui)) return true;
	const a = ed.viewDoc.activeElement;
	return !!a && ui.modal.contains(a) && closeChart(ed);
}

/** Whether the focus is in the window: the keys of the slide are not meant for the slide then. */
export function chartHasFocus(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	return !!ui && !ui.modal.hidden && ui.modal.contains(ed.viewDoc.activeElement);
}

/** Whether a key pressed now belongs to the data page although no cell has the focus: after Escape or a button of
 *  the table an arrow must not move the chart on the slide. */
export const chartDataFocus = (ed: EditorInstance): boolean => chartHasFocus(ed) && chartUis.get(ed)?.tab === "data";

/** Whether Ctrl/Cmd+Z with the focus in the window should undo the deck. A text or number box keeps the
 *  key for its own undo (as in the reference: its change was entered but the box still has the focus);
 *  a tick, a list or a colour draws the page again, which takes the focus off, so those never get here.
 *  A cell of the data table keeps it only while something is typed there: the focus never leaves the table. */
export function chartUndoOk(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	const a = ed.viewDoc.activeElement;
	if (!ui || ui.modal.hidden || !a || !ui.modal.contains(a)) return false;
	if (!isInput(a)) return true;
	return a.dataset.role === "chart-cell" ? !typedUnfinished(ed) : a.type !== "text" && a.type !== "number";
}

/** Follows the deck after every draw: closes the window when its chart or its page is gone, draws the
 *  visual or the data page again when the chart's option is not what the page was drawn from. */
export function syncChartModal(ed: EditorInstance): void {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return;
	const el = chartTarget(ed, ui);
	if (!el || ui.target?.page !== ed.pageId) {
		closeChart(ed);
		return;
	}
	if (ui.tab === "json") writeMapList(ed, ui);
	else if (ui.key !== formKey(el)) (ui.tab === "vis" ? drawVisual : drawData)(ed, ui);
}

/** What a press on something with a role does. */
function pressed(ed: EditorInstance, ui: ChartUi, node: HTMLElement, role: string): void {
	if (role === "chart-close") closeChart(ed);
	else if (role === "chart-ok") {
		if (ui.tab !== "json" || applyJson(ed, ui)) closeChart(ed);
	} else if (role === "chart-apply") applyJson(ed, ui);
	else if (role === "chart-map-import") void importMap(ed, ui);
	else if (role === "chart-tab") setTab(ed, ui, tabOf(node));
	else if (role === "chart-data-json") setTab(ed, ui, "json");
	else if (!toolPressed(ed, ui, role)) pageClicked(ed, ui, node);
}

/** A box was left: a cell of the data table, or a field of the visual page. */
function changed(ed: EditorInstance, ui: ChartUi, node: Element): void {
	if (isInput(node) && node.dataset.role === "chart-cell") cellChanged(ed, ui, node);
	else if (isInput(node) || isSelect(node)) void fieldChanged(ed, ui, node);
}

function build(ed: EditorInstance): ChartUi {
	const d = ed.doc;
	const btn = (role: string, text: string, attrs: Record<string, string> = {}, cls = "dje-json-btn"): HTMLButtonElement => h(d, "button", { cls, role, text, attrs: { type: "button", ...attrs } });
	const close = btn("chart-close", "×", { title: ed.t("關閉") }, "dje-json-close");
	setSign(d, close, "×");
	const tag = h(d, "span", { cls: "dje-json-name", role: "chart-target" });
	const head = h(d, "div", { cls: "dje-json-head dje-chart-head" }, [h(d, "b", { text: ed.t("編輯圖表") }), tag, close]);
	const tabs = { vis: btn("chart-tab", ed.t("視覺編輯"), { "data-tab": "vis" }), data: btn("chart-tab", ed.t("資料"), { "data-tab": "data" }), json: btn("chart-tab", "option JSON", { "data-tab": "json" }) };
	const vis = h(d, "div", { cls: "dje-chart-vis" });
	const data = buildDataPage(ed);
	const { page: json, area, maps } = buildJsonPage(ed);
	const apply = btn("chart-apply", ed.t("套用"), { disabled: "" });
	const ok = btn("chart-ok", ed.t("確認"), {}, "dje-json-btn dje-json-primary");
	const foot = h(d, "div", { cls: "dje-json-foot" }, [apply, ok]);
	const modal = h(d, "div", { cls: "dje-chart", role: "chart-modal", attrs: { hidden: "" } }, [head, h(d, "div", { cls: "dje-chart-tabs" }, [tabs.vis, tabs.data, tabs.json]), vis, data.page, json, foot]);
	const ui: ChartUi = { modal, tag, tabs, vis, data, json, area, maps, apply, target: null, tab: "vis", key: "", palette: null, fields: new Map() };
	ed.root.appendChild(modal);
	attachPanelDrag(ed, head, modal, MOVED);
	followTab(ed, ui);
	ed.listen(modal, "click", (e) => {
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("[data-role]") : null;
		if (node?.dataset.role) pressed(ed, ui, node, node.dataset.role);
	});
	attachData(ed, ui);
	/* A cell that was left shows what was made of its text: 1,234 is 1234. */
	listenTyped(ed, modal, (t) => changed(ed, ui, t), () => {
		if (ui.tab === "data" && !modal.hidden) drawData(ed, ui);
	});
	ed.listen(modal, "input", (e) => {
		const t = e.target;
		if (isInput(t) && t.dataset.role === "palette-color-input") syncCode(t);
	});
	return ui;
}

/** Opens the window for the chart `el` on the current page (for a window that is open already, points it at that chart). */
export function openChart(ed: EditorInstance, el: { id: string }): void {
	const ui = chartUis.get(ed) ?? build(ed);
	chartUis.set(ed, ui);
	ui.target = { page: ed.page().id, el: el.id };
	ui.data.at = null;
	ui.tag.textContent = ed.t("圖表：{0}", el.id);
	ui.modal.hidden = false;
	setTab(ed, ui, "vis");
	/* After the page is drawn: the window has its height then. The first line does not need the toolbar. */
	keepPanelInFrame(ed, ui.modal);
	dock(ed, ui);
}

/** Under the toolbar as long as it was not dragged (K81), and inside the tab in any case (K87). */
function dock(ed: EditorInstance, ui: ChartUi): void {
	if (!ui.modal.hidden) dockPanel(ed, ui.modal, ed.layout.toolbar, ui.modal.classList.contains(MOVED));
}

/** The toolbar takes a second row when the tab narrows, and the tab can get lower too: the window follows both. */
function followTab(ed: EditorInstance, ui: ChartUi): void {
	const Observer = ed.win.ResizeObserver as typeof ResizeObserver | undefined;
	if (typeof Observer !== "function") return;
	const watch = new Observer(() => dock(ed, ui));
	watch.observe(ed.layout.toolbar);
	watch.observe(ed.root);
}
