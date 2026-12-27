/* The small controls the whole-deck settings dialog (K37) is made of. Each takes the dialog's context,
 * builds a node with the `data-role` the comparison harness looks for, and translates its own text.
 * Nothing here knows what a control does: deck-actions.ts handles the events for the whole dialog. */
import type { Deck } from "../core/model/types";
import { h, nameBoxes } from "./dom";
import type { Translate } from "./i18n";
import type { EditorInstance } from "./instance";

export interface Ctx {
	ed: EditorInstance;
	d: Document;
	t: Translate;
	deck: Deck;
}

type Attrs = Readonly<Record<string, string>>;

/** One section of the dialog: a title and its rows. */
export function sec(c: Ctx, id: string, title: string, kids: readonly Node[]): HTMLElement {
	return h(c.d, "div", { cls: "dje-ds-sec", attrs: { "data-sec": id } }, [h(c.d, "div", { cls: "dje-ds-title", text: c.t(title) }), ...kids]);
}

export function row(c: Ctx, label: string | null, ...kids: Node[]): HTMLElement {
	if (label !== null) nameBoxes(kids, c.t(label));
	return h(c.d, "div", { cls: "dje-prop-row" }, [...(label === null ? [] : [h(c.d, "label", { text: c.t(label) })]), ...kids]);
}

export const note = (c: Ctx, text: string): HTMLElement => h(c.d, "div", { cls: "dje-prop-row" }, [h(c.d, "span", { cls: "dje-prop-unit", text })]);

export function check(c: Ctx, role: string, label: string, on: boolean, attrs: Attrs = {}, tip?: string): HTMLElement {
	const box = h(c.d, "input", { role, attrs: { type: "checkbox", ...attrs } });
	box.checked = on;
	return h(c.d, "label", { cls: "dje-prop-check", ...(tip ? { attrs: { title: c.t(tip) } } : {}) }, [box, c.d.createTextNode(c.t(label))]);
}

export function button(c: Ctx, role: string, text: string, on = false, attrs: Attrs = {}, tip?: string): HTMLButtonElement {
	const b = h(c.d, "button", { cls: `dje-prop-btn${on ? " dje-on" : ""}`, role, text, attrs: { type: "button", ...(tip ? { title: c.t(tip) } : {}), ...attrs } });
	if (on) b.dataset.on = "true";
	return b;
}

export function numBox(c: Ctx, role: string, value: number, min: number, max: number, attrs: Attrs = {}): HTMLInputElement {
	return h(c.d, "input", { cls: "dje-prop-size", role, attrs: { type: "number", step: "1", min: String(min), max: String(max), value: String(value), ...attrs } });
}

export function textBox(c: Ctx, role: string, value: string, attrs: Attrs = {}, tip?: string): HTMLInputElement {
	const box = h(c.d, "input", { cls: "dje-prop-size dje-prop-wide", role, attrs: { type: "text", ...(tip ? { title: c.t(tip) } : {}), ...attrs } });
	box.value = value;
	return box;
}

export function swatchBtn(c: Ctx, role: string, hex: string, attrs: Attrs = {}): HTMLButtonElement {
	const b = h(c.d, "button", { cls: "dje-prop-swatch", role, attrs: { type: "button", title: c.t("選色（設計師精選／Open Color／全色域）"), ...attrs } });
	b.style.background = `#${hex}`;
	return b;
}
