/* The chart window (C02): a floating panel over the editor with no dark layer, so the slide and the
 * properties panel stay usable while it is open. It has two pages: the visual edit page (chart-visual.ts
 * draws it, chart-actions.ts handles it) and the option JSON page (chart-json.ts). Built the first time it is opened and kept, hidden, after that.
 *
 * It is for one chart, remembered as a page id and an element id; selecting something else does not move
 * it, changing the page closes it. It follows the deck: when the chart's option was changed another way
 * (undo) the visual page is drawn again; when the chart or its page is gone the window closes. */
import { clampPanel } from "../core/model/layers";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { fieldChanged, pageClicked } from "./chart-actions";
import { chartTarget, chartUis, formKey, type ChartTab, type ChartUi } from "./chart-state";
import { syncCode } from "./palette";
import { drawVisual } from "./chart-visual";
import { applyJson, buildJsonPage, importMap, readJsonPage, writeMapList } from "./chart-json";

export { chartOpen } from "./chart-state";

const APPLY_WHY = "視覺編輯的改動已即時反映在畫布上，不需要按套用";
const APPLY_NOW = "寫入並重繪，面板留著繼續改";

function setTab(ed: EditorInstance, ui: ChartUi, tab: ChartTab): void {
	ui.tab = tab;
	ui.palette = null;
	for (const t of ["vis", "json"] as const) {
		const on = t === tab;
		ui.tabs[t].classList.toggle("dje-on", on);
		if (on) ui.tabs[t].dataset.on = "true";
		else delete ui.tabs[t].dataset.on;
		ui.tabs[t].setAttribute("aria-selected", String(on));
	}
	ui.vis.hidden = tab !== "vis";
	ui.json.hidden = tab !== "json";
	ui.apply.disabled = tab === "vis";
	ui.apply.title = ed.t(tab === "vis" ? APPLY_WHY : APPLY_NOW);
	if (tab === "vis") drawVisual(ed, ui);
	else readJsonPage(ed, ui);
}

/** Closes the window; false when it was not open. */
export function closeChart(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	ui.modal.hidden = true;
	ui.target = null;
	ui.palette = null;
	return true;
}

/** Escape: takes an open palette away first, then closes the window when the focus is in it; false otherwise. */
export function chartEscape(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	if (ui.palette !== null) {
		ui.palette = null;
		drawVisual(ed, ui);
		return true;
	}
	const a = ed.doc.activeElement;
	return !!a && ui.modal.contains(a) && closeChart(ed);
}

/** Whether Ctrl/Cmd+Z with the focus in the window should undo the deck. A text or number box keeps the
 *  key for its own undo (as in the reference: its change was entered but the box still has the focus);
 *  a tick, a list or a colour draws the page again, which takes the focus off, so those never get here. */
export function chartUndoOk(ed: EditorInstance): boolean {
	const ui = chartUis.get(ed);
	const a = ed.doc.activeElement;
	if (!ui || ui.modal.hidden || !a || !ui.modal.contains(a)) return false;
	return !(a instanceof ed.win.HTMLInputElement && (a.type === "text" || a.type === "number"));
}

/** Follows the deck after every draw: closes the window when its chart or its page is gone, draws the
 *  visual page again when the chart's option is not what the page was drawn from. */
export function syncChartModal(ed: EditorInstance): void {
	const ui = chartUis.get(ed);
	if (!ui || ui.modal.hidden) return;
	const el = chartTarget(ed, ui);
	if (!el || ui.target?.page !== ed.pageId) {
		closeChart(ed);
		return;
	}
	if (ui.tab === "vis" && ui.key !== formKey(el)) drawVisual(ed, ui);
	if (ui.tab === "json") writeMapList(ed, ui);
}

function attachDrag(ed: EditorInstance, head: HTMLElement, modal: HTMLElement): void {
	let drag: { id: number; dx: number; dy: number; w: number; h: number } | null = null;
	ed.listen(head, "pointerdown", (e) => {
		if (e.button !== 0 || (e.target instanceof ed.win.Element && e.target.closest("button"))) return;
		const r = modal.getBoundingClientRect();
		drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
		/* From here on only left and top place it (the stylesheet's default is right and top). */
		modal.classList.add("dje-chart-moved");
		modal.style.left = `${String(r.left)}px`;
		modal.style.top = `${String(r.top)}px`;
		try {
			head.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the title bar. */
		}
	});
	ed.listen(head, "pointermove", (e) => {
		if (!drag || e.pointerId !== drag.id) return;
		const at = clampPanel({ left: e.clientX - drag.dx, top: e.clientY - drag.dy }, { w: drag.w, h: drag.h }, { w: ed.win.innerWidth, h: ed.win.innerHeight });
		modal.style.left = `${String(at.left)}px`;
		modal.style.top = `${String(at.top)}px`;
	});
	const end = (e: PointerEvent): void => {
		if (drag && e.pointerId === drag.id) drag = null;
	};
	ed.listen(head, "pointerup", end);
	ed.listen(head, "pointercancel", end);
}

function build(ed: EditorInstance): ChartUi {
	const d = ed.doc;
	const btn = (role: string, text: string, attrs: Record<string, string> = {}, cls = "dje-json-btn"): HTMLButtonElement => h(d, "button", { cls, role, text, attrs: { type: "button", ...attrs } });
	const close = btn("chart-close", "×", { title: ed.t("關閉") }, "dje-json-close");
	const tag = h(d, "span", { cls: "dje-json-name", role: "chart-target" });
	const head = h(d, "div", { cls: "dje-json-head dje-chart-head" }, [h(d, "b", { text: ed.t("編輯圖表") }), tag, close]);
	const tabs = { vis: btn("chart-tab", ed.t("視覺編輯"), { "data-tab": "vis" }), json: btn("chart-tab", "option JSON", { "data-tab": "json" }) };
	const vis = h(d, "div", { cls: "dje-chart-vis" });
	const { page: json, area, maps } = buildJsonPage(ed);
	const apply = btn("chart-apply", ed.t("套用"), { disabled: "" });
	const ok = btn("chart-ok", ed.t("確認"), {}, "dje-json-btn dje-json-primary");
	const foot = h(d, "div", { cls: "dje-json-foot" }, [apply, ok]);
	const modal = h(d, "div", { cls: "dje-chart", role: "chart-modal", attrs: { hidden: "" } }, [head, h(d, "div", { cls: "dje-chart-tabs" }, [tabs.vis, tabs.json]), vis, json, foot]);
	const ui: ChartUi = { modal, tag, tabs, vis, json, area, maps, apply, target: null, tab: "vis", key: "", palette: null, fields: new Map() };
	ed.root.appendChild(modal);
	attachDrag(ed, head, modal);
	ed.listen(modal, "click", (e) => {
		const node = e.target instanceof ed.win.Element ? e.target.closest<HTMLElement>("[data-role]") : null;
		const role = node?.dataset.role;
		if (!node || !role) return;
		if (role === "chart-close") closeChart(ed);
		else if (role === "chart-ok") {
			if (ui.tab === "vis" || applyJson(ed, ui)) closeChart(ed);
		} else if (role === "chart-apply") applyJson(ed, ui);
		else if (role === "chart-map-import") void importMap(ed, ui);
		else if (role === "chart-tab") setTab(ed, ui, node.dataset.tab === "json" ? "json" : "vis");
		else pageClicked(ed, ui, node);
	});
	ed.listen(modal, "change", (e) => {
		const t = e.target;
		if (t instanceof ed.win.HTMLInputElement || t instanceof ed.win.HTMLSelectElement) void fieldChanged(ed, ui, t);
	});
	ed.listen(modal, "input", (e) => {
		const t = e.target;
		if (t instanceof ed.win.HTMLInputElement && t.dataset.role === "palette-color-input") syncCode(t);
	});
	return ui;
}

/** Opens the window for the chart `el` on the current page (for a window that is open already, points it at that chart). */
export function openChart(ed: EditorInstance, el: { id: string }): void {
	const ui = chartUis.get(ed) ?? build(ed);
	chartUis.set(ed, ui);
	ui.target = { page: ed.page().id, el: el.id };
	ui.tag.textContent = ed.t("圖表：{0}", el.id);
	ui.modal.hidden = false;
	setTab(ed, ui, "vis");
}
