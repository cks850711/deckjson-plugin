/* The size rows of the property panel (K12): the width and height of one selected picture. A typed
 * side scales the picture about its top-left corner with the other side following by the same
 * ratio, so a picture never changes shape from the panel. The rest of the layout tab (position,
 * units, ratio lock, other kinds of element) comes with K16 and goes beside this. */
import { dimFactor } from "../core/model/image";
import { scaleElements, type ResizableElement } from "../core/model/resize";
import type { PageElement } from "../core/model/types";
import { cloneJson } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";

export interface SizeRefs {
	w: HTMLInputElement;
	h: HTMLInputElement;
}

/** The one selected picture the size rows are for, or null. */
export function imageTarget(ed: EditorInstance): PageElement | null {
	const [only, ...rest] = ed.selected();
	return only && !rest.length && only.type === "image" && ed.editing === null ? only : null;
}

function sizeRow(ed: EditorInstance, label: string, role: string): [HTMLElement, HTMLInputElement] {
	const field = h(ed.doc, "input", { cls: "dje-prop-size", role, attrs: { type: "number", step: "1", title: ed.t(label) } });
	return [h(ed.doc, "div", { cls: "dje-prop-row" }, [h(ed.doc, "label", { text: ed.t(label) }), field, h(ed.doc, "span", { cls: "dje-prop-unit", text: "px" })]), field];
}

/** Builds the panel of a picture: the layout tab with width and height. */
export function buildImagePanel(ed: EditorInstance): SizeRefs {
	const tab = h(ed.doc, "button", { cls: "dje-prop-tab dje-on", role: "prop-tab", text: ed.t("版面"), attrs: { type: "button", "data-tab": "layout" } });
	const [wRow, w] = sizeRow(ed, "寬", "size-w");
	const [hRow, hh] = sizeRow(ed, "高", "size-h");
	ed.layout.props.replaceChildren(h(ed.doc, "div", { cls: "dje-prop-tabs" }, [tab]), wRow, hRow);
	return { w, h: hh };
}

/** Shows the picture's size in the fields, unless one is being typed in. */
export function syncSize(ed: EditorInstance, refs: SizeRefs, el: PageElement): void {
	const size = ed.sizeOf(el);
	if (ed.doc.activeElement !== refs.w) refs.w.value = String(Math.round(size.w));
	if (ed.doc.activeElement !== refs.h) refs.h.value = String(Math.round(size.h));
}

/** A width or height was entered. Anything that is not a positive number puts the old value back. */
export function applySide(ed: EditorInstance, refs: SizeRefs, el: PageElement, isWidth: boolean): void {
	const field = isWidth ? refs.w : refs.h;
	const text = field.value.trim();
	const size = ed.sizeOf(el);
	const f = text === "" ? null : dimFactor(isWidth ? size.w : size.h, Number(text));
	if (f === null) {
		field.value = String(Math.round(isWidth ? size.w : size.h));
		return;
	}
	ed.commitUndo();
	const orig = cloneJson(el) as unknown as ResizableElement;
	const patch = scaleElements([orig], { x: Number(el.x), y: Number(el.y) }, f, f, false)[0]?.patch;
	if (patch) Object.assign(el, patch);
	void ed.render();
}
