/* The layout tab, which every element has (K16): position and size in px, pt or cm, ratio lock and
 * font sync, the scale slider, opacity, angle and flips, and the order of the elements. What typing a
 * size does to each kind of element is in the core (layout-props.ts); this file builds the rows and
 * says what each control does. The two sliders act while they are dragged (props-range.ts). */
import { DIM_UNITS, dimPatch, dimPx, dimStep, dimText, layoutKind, sharedOpacity, quarterTurn, angleValue, scaleText, SCALE_RANGE, SCALE_STOPS } from "../core/model/layout-props";
import { centerInStage } from "../core/model/multi-select";
import { cloneJson } from "../core/model/util";
import { selectedToEnd } from "./actions";
import { beforeTableChange } from "./cell-edit";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { fitContent, fitTableRows } from "./fit";
import { groupBBox, type Box } from "../core/model/selection";
import { multiTarget, panelTarget, sub } from "./props-tabs";
import { button, checkField, row, unit, type Builder } from "./props-widgets";
import { applyBox, formatTarget, type Editable } from "./text-edit";
import { showEntered } from "./typed-field";

type Flags = { flipH?: boolean; flipV?: boolean; rot?: number };

/** Changes the element as one undo step and draws again. A text box or shape goes through
 *  applyBox(), which also reads back what is being typed when its text is edited. */
export function mutate(ed: EditorInstance, fn: (el: Editable) => void, readBack = true): void {
	if (formatTarget(ed)) {
		applyBox(ed, fn, readBack);
		return;
	}
	const el = panelTarget(ed);
	if (!el) return;
	/* A table whose cell is edited: what was typed is read back first (cell-edit.ts). */
	if (ed.cellEdit) beforeTableChange(ed);
	else ed.commitUndo();
	fn(el);
	void ed.render();
}

/** The bounding box of the selection while several elements are selected (K17), else null. */
export const selectionBox = (ed: EditorInstance): Box | null => {
	const many = multiTarget(ed);
	return many ? groupBBox(many, ed.sizeOf) : null;
};

/** Each length field and where it reads its pixels from: the element's, or the box of the selection
 *  when there are several. A table's height is its drawn height. */
export const DIMS: ReadonlyMap<string, (ed: EditorInstance, el: Editable) => number> = new Map([
	["pos-x", (ed, el) => selectionBox(ed)?.x ?? Number(el.x)],
	["pos-y", (ed, el) => selectionBox(ed)?.y ?? Number(el.y)],
	["size-w", (ed, el) => selectionBox(ed)?.w ?? ed.sizeOf(el).w],
	["size-h", (ed, el) => selectionBox(ed)?.h ?? ed.sizeOf(el).h],
]);

export function dimRow(b: Builder, label: string, role: string): HTMLElement {
	const read = DIMS.get(role);
	const st = b.ed.propsState;
	const node = h(b.ed.doc, "input", { cls: "dje-prop-size", role, attrs: { type: "number", step: String(dimStep(st.dimUnit)), title: b.ed.t(label) } });
	const where = unit(b, st.dimUnit);
	b.syncs.push((_s, el) => {
		if (read && b.ed.viewDoc.activeElement !== node) node.value = dimText(read(b.ed, el), st.dimUnit);
	});
	return row(b, label, node, where);
}

export function unitRow(b: Builder): HTMLElement {
	const st = b.ed.propsState;
	const buttons = DIM_UNITS.map((u) => button(b, { role: "dim-unit", title: u, text: u, attrs: { "data-unit": u }, on: () => st.dimUnit === u }));
	return row(b, "單位", ...buttons);
}

function scaleRow(b: Builder): HTMLElement {
	const st = b.ed.propsState;
	const slider = h(b.ed.doc, "input", { cls: "dje-prop-range", role: "scale-slider", attrs: { type: "range", min: String(SCALE_RANGE.min), max: String(SCALE_RANGE.max), step: String(SCALE_RANGE.step), value: "1", list: `${b.ed.idPrefix}-scale-ticks`, title: b.ed.t("縮放") } });
	const ticks = h(b.ed.doc, "datalist", { attrs: { id: `${b.ed.idPrefix}-scale-ticks` } }, SCALE_STOPS.map((v) => h(b.ed.doc, "option", { attrs: { value: String(v) } })));
	const shown = unit(b, scaleText(1));
	shown.dataset.role = "scale-value";
	b.syncs.push(() => {
		if (st.scaleOrig) return;
		slider.value = "1";
		shown.textContent = scaleText(1);
	});
	const font = checkField(b, "scale-font", "含字級", () => st.scaleFont);
	font.title = b.ed.t("縮放時字級一起放大");
	return row(b, "縮放", slider, ticks, shown, font);
}

/** The ratio lock and font sync, for one element and for a selection. */
export function lockRow(b: Builder): HTMLElement {
	const st = b.ed.propsState;
	return row(b, null, checkField(b, "ratio-lock", "比例鎖定", () => st.ratioLock), checkField(b, "font-sync", "字級同步", () => st.fontSync));
}

/** Centre on the slide, for one element and for a selection (the whole box moves). */
export function centerRow(b: Builder): HTMLElement {
	const c = (role: string, text: string, title: string): HTMLElement => button(b, { role, title, text: b.ed.t(text) });
	return row(b, null, c("align-page-h", "橫中", "水平置中"), c("align-page-v", "縱中", "垂直置中"));
}

/** The opacity slider, for one element and for a selection. When the elements differ it stands at 100, as in the
 *  reference, and the text beside it says so (K99). */
export function opacityRow(b: Builder): HTMLElement {
	const st = b.ed.propsState;
	st.opacityDirty = false;
	const slider = h(b.ed.doc, "input", { cls: "dje-prop-range", role: "opacity", attrs: { type: "range", min: "0", max: "100", step: "1", value: "100", title: b.ed.t("不透明") } });
	const shown = unit(b, "100%");
	shown.dataset.role = "opacity-value";
	b.syncs.push((_s, el) => {
		if (st.opacityDirty) return;
		const v = sharedOpacity(multiTarget(b.ed) ?? [el]);
		slider.value = String(v ?? 100);
		shown.textContent = v === null ? b.ed.t("不同") : `${String(v)}%`;
	});
	return row(b, "不透明", slider, shown);
}

function angleRows(b: Builder): HTMLElement[] {
	const angle = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "rotation", attrs: { type: "number", step: "0.1", title: b.ed.t("角度") } });
	b.syncs.push((_s, el) => {
		if (b.ed.viewDoc.activeElement !== angle) angle.value = String((el as Flags).rot || 0);
	});
	const flip = (role: string, key: "flipH" | "flipV", text: string, title: string): HTMLElement => button(b, { role, title, text, on: (_s, el) => !!(el as Flags)[key] });
	return [
		row(b, "角度", angle, unit(b, "°"), button(b, { role: "rotate-90", title: "順時針轉 90°", text: "↻ 90°" })),
		row(b, null, flip("flip-h", "flipH", "⇋", "水平翻轉"), flip("flip-v", "flipV", "⇅", "垂直翻轉")),
	];
}

function orderRow(b: Builder): HTMLElement {
	const o = (role: string, text: string, title: string): HTMLElement => button(b, { role, title, text });
	return row(b, null, o("order-front", "⤒", "置頂"), o("order-forward", "↑", "上移一層"), o("order-backward", "↓", "下移一層"), o("order-back", "⤓", "置底"));
}

export function layoutRows(b: Builder, el: Editable): HTMLElement[] {
	const k = layoutKind(el);
	const rows = [unitRow(b), dimRow(b, "X", "pos-x"), dimRow(b, "Y", "pos-y"), dimRow(b, "寬", "size-w"), dimRow(b, "高", "size-h")];
	if (el.type === "text") {
		const title = b.ed.t("把框縮放到剛好裝下文字：橫書調高、直書調寬");
		rows.push(row(b, null, h(b.ed.doc, "button", { cls: "dje-prop-btn", role: "fit-content", text: b.ed.t("貼合內容"), attrs: { type: "button", "aria-label": title } })));
	}
	if (el.type === "table") {
		const title = b.ed.t("每一列調成剛好裝下文字，再上下留約 5px 的空隙，列會變高也會變矮。\n儲存格上下沒有內距，不留空隙字會貼著框線。");
		rows.push(row(b, null, h(b.ed.doc, "button", { cls: "dje-prop-btn", role: "table-fit-rows", text: b.ed.t("列高貼合內容"), attrs: { type: "button", "aria-label": title } })));
	}
	if (k.lock) {
		rows.push(lockRow(b));
	}
	rows.push(sub(b, "變形"), scaleRow(b), opacityRow(b), centerRow(b));
	if (k.rotate) rows.push(...angleRows(b));
	rows.push(sub(b, "排列"), orderRow(b));
	return rows;
}

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

/** A length field was entered: position is rounded to whole pixels, a size follows the element's
 *  rule (core dimPatch). The field then shows the value the element really has. */
function lengthChange(role: string): Change {
	return (ed, node) => {
		const el = panelTarget(ed);
		const read = DIMS.get(role);
		if (!el || !read) return;
		const st = ed.propsState;
		const px = dimPx(node.value, st.dimUnit);
		if (role === "pos-x" || role === "pos-y") {
			mutate(ed, (e) => void Object.assign(e, { [role === "pos-x" ? "x" : "y"]: Math.round(px) }));
		} else {
			const patch = dimPatch(cloneJson(el), role === "size-w", px, ed.sizeOf(el), st);
			if (patch) mutate(ed, (e) => void Object.assign(e, patch));
		}
		showEntered(ed, node, ed.render(), () => {
			const now = panelTarget(ed);
			return now ? dimText(read(ed, now), st.dimUnit) : undefined;
		});
	};
}

const flag = (key: "ratioLock" | "fontSync" | "scaleFont"): Change => (ed, node) => {
	ed.propsState[key] = (node as HTMLInputElement).checked;
};

export const LAYOUT_CHANGES: ReadonlyMap<string, Change> = new Map<string, Change>([
	...["pos-x", "pos-y", "size-w", "size-h"].map((r): [string, Change] => [r, lengthChange(r)]),
	["rotation", (ed, node) => mutate(ed, (e) => void Object.assign(e, { rot: angleValue(node.value) }))],
	["ratio-lock", flag("ratioLock")],
	["font-sync", flag("fontSync")],
	["scale-font", flag("scaleFont")],
]);

/** Moves the element in the page's order: to an end, or one step (not at all at that end). */
function reorder(ed: EditorInstance, role: string): void {
	const el = panelTarget(ed);
	if (!el) return;
	if (role === "order-front" || role === "order-back") {
		selectedToEnd(ed, role === "order-front");
		return;
	}
	const list = ed.elements();
	const i = list.indexOf(el);
	const to = role === "order-forward" ? i + 1 : i - 1;
	if (to < 0 || to >= list.length) return;
	ed.commitUndo();
	list.splice(i, 1);
	list.splice(to, 0, el);
	void ed.render();
}

/** Puts one element in the middle of the slide along an axis, by its unrotated box. */
function centerOne(ed: EditorInstance, axis: "h" | "v"): void {
	mutate(ed, (e) => {
		const size = ed.sizeOf(e);
		const box = { x: Number(e.x), y: Number(e.y), w: size.w, h: size.h };
		const shift = centerInStage(box, axis, ed.deck.stage);
		if (axis === "h") e.x = box.x + shift;
		else e.y = box.y + shift;
	});
}

/** The dissolve button of a single selected member: the whole group is freed, the member stays
 *  selected (and keeps being edited if its text is). */
function ungroupMember(ed: EditorInstance): void {
	mutate(ed, (e) => {
		const gid = e.groupId;
		if (!gid) return;
		for (const m of ed.elements()) if (m.groupId === gid) delete m.groupId;
	}, false);
}

/** What a pressed button of the layout tab does; false for buttons that are not its own. */
export function layoutPressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	if (role === "rotate-90") mutate(ed, (e) => void Object.assign(e, { rot: quarterTurn((e as Flags).rot) }));
	else if (role === "flip-h" || role === "flip-v") {
		const key = role === "flip-h" ? "flipH" : "flipV";
		mutate(ed, (e) => void Object.assign(e, { [key]: !(e as Flags)[key] }));
	} else if (role.startsWith("order-")) reorder(ed, role);
	else if (role === "align-page-h" || role === "align-page-v") centerOne(ed, role === "align-page-h" ? "h" : "v");
	else if (role === "ungroup") ungroupMember(ed);
	else if (role === "fit-content") void fitContent(ed);
	else if (role === "table-fit-rows") void fitTableRows(ed);
	else return false;
	return true;
}
