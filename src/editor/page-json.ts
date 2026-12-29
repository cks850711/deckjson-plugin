/* The page JSON panel (K38): a floating panel with the JSON of the page being edited (of the master while
 * it is edited), laid out and with the pictures hidden (core json-assets.ts). Text changed there is
 * written to the page by "Apply to slide" (json-apply.ts); a text that is wrong is not applied and the
 * reason is told. Selecting one element on the slide marks its object in the text, and so does editing
 * one cell of a table (the cell's own object).
 *
 * The panel never takes the keyboard focus (the slide's keys must keep working). Until the text is
 * changed by hand it follows the deck: every draw reads the page again. Once it has been changed it is
 * the person's, and is read over only by Refresh, by closing and opening, or after Apply. The text
 * remembers what it was read from, so a text typed for one page and applied after another page was
 * opened still goes to the page it was typed for. */
import { cellRange, elementRange, type Range } from "../core/model/json-locate";
import { maskedJson } from "../core/model/json-assets";
import type { JsonSource } from "../core/model/page-json";
import { cloneJson } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { applyPageText } from "./json-apply";
import { copyWithFlash } from "./json-copy";
import { button, type Builder } from "./props-widgets";
import { isElement } from "./realm";

const sourceNow = (ed: EditorInstance): JsonSource => (ed.masterEdit ? { kind: "master" } : { kind: "page", id: ed.page().id });
const dataNow = (ed: EditorInstance): unknown => (ed.masterEdit ? { elements: ed.deck.master?.elements ?? [] } : ed.page());

function titleNow(ed: EditorInstance): string {
	if (ed.masterEdit) return ed.t("母版");
	return ed.page().name || ed.t("頁 {0}", ed.pageIndex() + 1);
}

const oneSelected = (ed: EditorInstance): string => (ed.selIds.length === 1 ? (ed.selIds[0] ?? "") : "");
const cellNow = (ed: EditorInstance, id: string): string | null => (ed.cellEdit && ed.cellEdit.id === id ? `${String(ed.cellEdit.r)},${String(ed.cellEdit.c)}` : null);

/** Puts `text` in the text area with the caret at the end and nothing selected (a browser does this on
 *  its own; setting the caret too keeps it true wherever the text area is not a browser's). A text the
 *  area already has is left alone, mark and all, as a browser leaves it. Returns whether it changed. */
function setText(ta: HTMLTextAreaElement, text: string): boolean {
	if (ta.value === text) return false;
	ta.value = text;
	ta.setSelectionRange(text.length, text.length);
	return true;
}

/** Reads the open page (the master) again: text, title and what the text is for; drops what was typed. */
export function refreshPageJson(ed: EditorInstance): void {
	const st = ed.jsonState;
	if (!st.area || !st.name) return;
	if (setText(st.area, maskedJson(dataNow(ed), st.keys))) st.mark = { id: "", cell: null };
	st.name.textContent = ` — ${titleNow(ed)}`;
	st.source = sourceNow(ed);
	st.dirty = false;
}

/** Selects the object of the element (the cell) in the text, without focusing the text. */
function markIn(ed: EditorInstance, id: string, cell: string | null): void {
	const ta = ed.jsonState.area;
	if (!ta) return;
	const range: Range | null = cell ? cellRange(ta.value, id, Number(cell.split(",")[0]), Number(cell.split(",")[1])) : elementRange(ta.value, id);
	if (!range) return;
	ta.setSelectionRange(range[0], range[1]);
	const line = ta.value.slice(0, range[0]).split("\n").length;
	const lh = parseFloat(ed.win.getComputedStyle(ta).lineHeight) || 16;
	ta.scrollTop = Math.max(0, (line - 2) * lh);
}

/** Follows the deck and the selection; called at the end of every draw and of every change of selection.
 *  With one element selected its object is marked; with none or several the mark stays where it was
 *  (until the text is read over with other text). */
export function syncPageJson(ed: EditorInstance): void {
	const st = ed.jsonState;
	if (!st.panel || st.panel.hidden || !st.area || !st.name) return;
	const id = oneSelected(ed);
	const cell = id ? cellNow(ed, id) : null;
	if (!st.dirty) {
		st.source = sourceNow(ed);
		st.name.textContent = ` — ${titleNow(ed)}`;
		if (setText(st.area, maskedJson(dataNow(ed), st.keys))) st.mark = { id: "", cell: null };
	}
	/* The same element still selected is left as it is: the mark may be a cell's, which stays marked
	   after the edit of the cell ends. */
	if (!id || (id === st.mark.id && !(cell !== null && cell !== st.mark.cell))) return;
	st.mark = { id, cell };
	markIn(ed, id, cell);
}

export function openPageJson(ed: EditorInstance): void {
	const st = ed.jsonState;
	if (!st.panel) return;
	st.panel.hidden = false;
	refreshPageJson(ed);
	const id = oneSelected(ed);
	st.mark = { id, cell: id ? cellNow(ed, id) : null };
	if (id) markIn(ed, id, st.mark.cell);
}

/** Takes the panel away. With text changed by hand it is only out of sight: what is returned brings it back. */
export function hidePageJson(ed: EditorInstance): (() => void) | null {
	const { panel, dirty } = ed.jsonState;
	if (!panel || panel.hidden) return null;
	panel.hidden = true;
	return dirty ? () => void (panel.hidden = false) : null;
}

/** The "this slide's JSON" button: in the page panel, the master's panel and an element's action row. */
export const pageJsonButton = (b: Builder): HTMLElement => button(b, { role: "page-json-open", title: "開啟本頁 JSON 面板（點畫布元素會聚焦其 JSON）", text: b.ed.t("本頁 JSON") });

/** What a press of the button does; false for any other role. */
export function pageJsonPressed(ed: EditorInstance, role: string): boolean {
	if (role !== "page-json-open") return false;
	openPageJson(ed);
	return true;
}

async function press(ed: EditorInstance, node: HTMLElement): Promise<void> {
	const st = ed.jsonState;
	if (!st.panel || !st.area) return;
	switch (node.dataset.role) {
		case "page-json-close":
			st.panel.hidden = true;
			break;
		case "page-json-refresh":
			refreshPageJson(ed);
			break;
		case "page-json-copy":
			await copyWithFlash(ed, node, st.area.value);
			break;
		case "page-json-copy-raw":
			await copyWithFlash(ed, node, JSON.stringify(cloneJson(dataNow(ed)), null, 1));
			break;
		case "page-json-apply":
			if (await applyPageText(ed, st.area.value, st.source)) refreshPageJson(ed);
			break;
	}
}

export function attachPageJson(ed: EditorInstance): void {
	const doc = ed.doc;
	const btn = (role: string, label: string, cls = "dje-json-btn", title?: string) => h(doc, "button", { cls, role, text: ed.t(label), attrs: { type: "button", ...(title ? { title: ed.t(title) } : {}) } });
	const name = h(doc, "span", { cls: "dje-json-name", role: "page-json-name" });
	const close = h(doc, "button", { cls: "dje-json-close", role: "page-json-close", sign: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("本頁 JSON") }), name, close]);
	const area = h(doc, "textarea", { cls: "dje-json-area", role: "page-json-area", attrs: { spellcheck: "false", "aria-label": ed.t("本頁 JSON") } });
	const raw = btn("page-json-copy-raw", "複製（含 base64）", "dje-json-btn", "不遮罩圖片，複製含完整 base64 的本頁 JSON。給能讀 deck JSON 的外部工具用——@asset 佔位只有本簡報自己還原得回來");
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [btn("page-json-refresh", "重新讀取"), btn("page-json-copy", "複製"), raw, btn("page-json-apply", "套用本頁", "dje-json-btn dje-json-primary")]);
	const panel = h(doc, "div", { cls: "dje-json-panel", role: "page-json-panel", attrs: { hidden: "" } }, [head, area, foot]);
	Object.assign(ed.jsonState, { panel, area, name });
	ed.root.appendChild(panel);
	ed.listen(area, "input", () => void (ed.jsonState.dirty = true));
	ed.listen(panel, "click", (e) => {
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node) void press(ed, node);
	});
}
