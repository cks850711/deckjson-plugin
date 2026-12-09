/* The layer panel (K27): a floating panel that lists the elements of the page being edited (of the
 * master while it is edited), the top-most element first. A row selects its element (a group's
 * member selects the whole group), the eye hides it, the lock keeps it from being picked or dragged on
 * the slide; dragging a row reorders (layers-drag.ts), dragging the title bar moves the panel.
 *
 * The panel is built once per editor and shown or hidden, so it keeps its place when closed. Row nodes
 * are kept per element id and reused on every draw: a selection change only changes the marks on them.
 * It is drawn from setSelection(), which every redraw ends with, so any change to the page reaches it. */
import { groupMembers } from "../core/model/selection";
import { layerText, selectionAfterLock, toggleFlag } from "../core/model/layers";
import { LINE_KINDS, SHAPES } from "../core/model/shapes";
import type { PageElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { attachLayersDrag, endRowDrag, type RowDrag } from "./layers-drag";
import { shapeName } from "./shape-names";
import { commitTextEdit } from "./text-edit";
import { isElement } from "./realm";

/** What the panel keeps between draws. Lives on the editor instance. */
export interface LayersState {
	panel: HTMLElement | null;
	list: HTMLElement | null;
	rows: Map<string, HTMLElement>;
	drag: RowDrag | null;
	/** Set when a drag ended: the click that follows it must not pick a row. */
	swallowClick: boolean;
}

export const newLayersState = (): LayersState => ({ panel: null, list: null, rows: new Map(), drag: null, swallowClick: false });

const TYPE_NAMES: Readonly<Record<string, string>> = { text: "文字", table: "表格", image: "圖片", shape: "形狀", chart: "圖表", video: "影片" };
const TYPE_MARKS: Readonly<Record<string, string>> = { text: "T", table: "▦", image: "▨", shape: "◇", chart: "▥", video: "▶" };
const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** What a row says: the text of a text box or of a shape with text, else the shape's name, else the
 *  type's name (an unknown type is named by itself). */
export function layerLabel(ed: EditorInstance, el: PageElement): string {
	const text = layerText(el);
	if (text) return text;
	const kind = String(el.type);
	if (el.type === "shape") {
		const key = String((el as { shape?: unknown }).shape);
		return own(LINE_KINDS, key) || own(SHAPES, key) ? shapeName(ed.t, ed.lang, key) : ed.t("形狀");
	}
	return own(TYPE_NAMES, kind) ? ed.t(TYPE_NAMES[kind] ?? kind) : kind;
}

function buildRow(ed: EditorInstance, id: string): HTMLElement {
	const doc = ed.doc;
	const btn = (role: string, title: string) => h(doc, "button", { cls: "dje-layer-btn", role, attrs: { type: "button", title: ed.t(title) } });
	const mark = h(doc, "span", { cls: "dje-layer-mark", role: "layer-mark" });
	const name = h(doc, "span", { cls: "dje-layer-name", role: "layer-name" });
	return h(doc, "div", { cls: "dje-layer-row", role: "layer-row", attrs: { "data-id": id } }, [btn("layer-eye", "顯示／隱藏"), btn("layer-lock", "鎖定（畫布不可選拖）"), mark, name]);
}

function updateRow(ed: EditorInstance, row: HTMLElement, el: PageElement): void {
	const sel = ed.selIds.includes(el.id);
	const set = (name: string, on: boolean): void => {
		if (on) row.dataset[name] = "true";
		else delete row.dataset[name];
	};
	set("selected", sel);
	set("hidden", !!el.hidden);
	set("locked", !!el.locked);
	row.classList.toggle("dje-layer-sel", sel);
	row.classList.toggle("dje-layer-hid", !!el.hidden);
	const eye = row.querySelector('[data-role="layer-eye"]');
	const lock = row.querySelector('[data-role="layer-lock"]');
	if (eye) eye.textContent = el.hidden ? "◌" : "◉";
	if (lock) lock.textContent = el.locked ? "▣" : "▢";
	const mark = row.querySelector('[data-role="layer-mark"]');
	if (mark) mark.textContent = own(TYPE_MARKS, String(el.type)) ? (TYPE_MARKS[String(el.type)] ?? "◇") : "◇";
	const name = layerLabel(ed, el);
	const text = (el.groupId ? "⧉ " : "") + name;
	const label = row.querySelector('[data-role="layer-name"]');
	if (label && label.textContent !== text) label.textContent = text;
	row.title = el.id;
}

/** Brings the list up to date. Cheap when the panel is closed. */
export function drawLayers(ed: EditorInstance): void {
	const st = ed.layersState;
	if (!st.panel || !st.list || st.panel.hidden) return;
	const els = ed.elements();
	const live = new Set(els.map((e) => e.id));
	for (const id of Array.from(st.rows.keys())) if (!live.has(id)) st.rows.delete(id);
	const children: HTMLElement[] = [];
	for (let i = els.length - 1; i >= 0; i--) {
		const el = els[i];
		if (!el) continue;
		let row = st.rows.get(el.id);
		if (!row) {
			row = buildRow(ed, el.id);
			st.rows.set(el.id, row);
		}
		updateRow(ed, row, el);
		children.push(row);
	}
	const now = Array.from(st.list.children);
	if (now.length !== children.length || children.some((c, i) => c !== now[i])) st.list.replaceChildren(...children);
}

/** Opens the panel, or closes it when it is open. */
export function toggleLayers(ed: EditorInstance): void {
	const p = ed.layersState.panel;
	if (!p) return;
	p.hidden = !p.hidden;
	ed.layout.toolbar.querySelector('[data-role="layers-toggle"]')?.classList.toggle("dje-on", !p.hidden);
	if (p.hidden) return;
	drawLayers(ed);
	keepInWindow(ed, p);
}

/** A window that got smaller while the panel was closed must not leave it out of reach. */
function keepInWindow(ed: EditorInstance, p: HTMLElement): void {
	if (p.style.left === "") return;
	const r = p.getBoundingClientRect();
	const left = Math.max(0, Math.min(ed.win.innerWidth - r.width, r.left));
	const top = Math.max(0, Math.min(ed.win.innerHeight - r.height, r.top));
	p.style.left = `${String(left)}px`;
	p.style.top = `${String(top)}px`;
}

function pick(ed: EditorInstance, el: PageElement): void {
	/* A hidden element is not on the slide: there is nothing to select there. */
	if (el.hidden) return;
	commitTextEdit(ed, false);
	ed.setSelection(groupMembers(ed.elements(), el).map((m) => m.id));
}

function flip(ed: EditorInstance, el: PageElement, key: "hidden" | "locked"): void {
	commitTextEdit(ed, false);
	ed.commitUndo();
	if (toggleFlag(el, key) && key === "locked") ed.selIds = selectionAfterLock(ed.elements(), ed.selIds, el.id);
	void ed.render();
}

export function attachLayers(ed: EditorInstance): void {
	const doc = ed.doc;
	const close = h(doc, "button", { cls: "dje-layers-close", role: "layers-close", text: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-layers-head", role: "layers-head" }, [h(doc, "b", { text: ed.t("圖層") }), close]);
	const list = h(doc, "div", { cls: "dje-layers-list", role: "layers-list" });
	const panel = h(doc, "div", { cls: "dje-layers", role: "layers-panel", attrs: { hidden: "" } }, [head, list]);
	ed.layersState.panel = panel;
	ed.layersState.list = list;
	ed.root.appendChild(panel);
	ed.listen(close, "click", () => toggleLayers(ed));
	ed.listen(list, "click", (e) => {
		if (ed.layersState.swallowClick) {
			ed.layersState.swallowClick = false;
			return;
		}
		const target = isElement(e.target) ? e.target : null;
		const id = target?.closest<HTMLElement>('[data-role="layer-row"]')?.dataset.id;
		const el = ed.elements().find((x) => x.id === id);
		if (!el) return;
		const button = target?.closest<HTMLElement>('[data-role="layer-eye"], [data-role="layer-lock"]');
		if (button) flip(ed, el, button.dataset.role === "layer-eye" ? "hidden" : "locked");
		else pick(ed, el);
	});
	attachLayersDrag(ed, head, list, close);
}

/** Stops a row drag in progress. */
export function destroyLayers(ed: EditorInstance): void {
	endRowDrag(ed);
	ed.layersState.rows.clear();
}
