/* The controls the text panel is made of. Each builder makes the node and registers, in the
 * builder's `syncs`, how that node follows the style at the caret or selection, so the panel is
 * built once and then only updated in place while the caret moves. A field that has the focus is
 * left alone: what is being typed is the person's until it is entered. */
import type { PanelRun } from "../core/model/runs";
import type { NumSpec } from "../core/model/text-props";
import { h, nameBoxes } from "./dom";
import type { EditorInstance } from "./instance";
import type { PanelSync } from "./props-state";
import type { Editable } from "./text-edit";

export interface Builder {
	readonly ed: EditorInstance;
	readonly syncs: PanelSync[];
}

type Read<T> = (s: PanelRun, el: Editable) => T;

/** A label is its source text, or the source text with the values for its `{0}` places. */
export type Label = string | readonly [string, ...(string | number)[]];

export function row(b: Builder, label: Label | null, ...kids: HTMLElement[]): HTMLElement {
	const text = label === null ? "" : typeof label === "string" ? b.ed.t(label) : b.ed.t(...label);
	if (text) nameBoxes(kids, text);
	return h(b.ed.doc, "div", { cls: "dje-prop-row" }, [...(text ? [h(b.ed.doc, "label", { text })] : []), ...kids]);
}

/** A row of alignment buttons behind a short label that tells two such rows apart (K61); tighter than other rows so
 *  that three English names still fit beside it. */
export function alignRow(b: Builder, label: Label, ...kids: HTMLElement[]): HTMLElement {
	const node = row(b, label, ...kids);
	node.classList.add("dje-align-row");
	return node;
}

export const unit = (b: Builder, text: string): HTMLElement => h(b.ed.doc, "span", { cls: "dje-prop-unit", text });

interface ButtonSpec {
	role: string;
	/** Source text of the tooltip and accessible name. */
	title: string;
	text: string;
	attrs?: Readonly<Record<string, string>>;
	/** Whether the button shows as pressed; a button without it is a plain action. */
	on?: Read<boolean>;
}

/* A panel button is named by aria-label alone: Obsidian pops it up as the tooltip, in popout windows too, and a
 * title beside it would bring the browser's own box up over that one (K62). */
export function button(b: Builder, spec: ButtonSpec): HTMLElement {
	const title = b.ed.t(spec.title);
	const attrs = { type: "button", "aria-label": title, ...(spec.on ? { "aria-pressed": "false" } : {}), ...spec.attrs };
	const node = h(b.ed.doc, "button", { cls: "dje-prop-btn", role: spec.role, text: spec.text, attrs });
	const on = spec.on;
	if (on) {
		b.syncs.push((s, el) => {
			const v = on(s, el);
			node.classList.toggle("dje-on", v);
			node.setAttribute("aria-pressed", String(v));
		});
	}
	return node;
}

const focused = (b: Builder, node: HTMLElement): boolean => b.ed.viewDoc.activeElement === node;

export function numberField(b: Builder, role: string, title: string, spec: NumSpec, read: Read<number>, extra: Readonly<Record<string, string>> = {}): HTMLInputElement {
	const attrs: Record<string, string> = { type: "number", step: String(spec.step), title: b.ed.t(title), ...extra };
	if (spec.min !== undefined) attrs.min = String(spec.min);
	if (spec.max !== undefined) attrs.max = String(spec.max);
	const node = h(b.ed.doc, "input", { cls: "dje-prop-size", role, attrs });
	b.syncs.push((s, el) => {
		if (!focused(b, node)) node.value = String(read(s, el));
	});
	return node;
}

export function textField(b: Builder, role: string, title: string, placeholder: string, read: Read<string>): HTMLInputElement {
	const attrs = { type: "text", title: b.ed.t(title), placeholder: b.ed.t(placeholder) };
	const node = h(b.ed.doc, "input", { cls: "dje-prop-size dje-prop-wide", role, attrs });
	b.syncs.push((s, el) => {
		if (!focused(b, node)) node.value = read(s, el);
	});
	return node;
}

export function selectField(b: Builder, role: string, options: readonly (readonly [string, string])[], read: Read<string>): HTMLSelectElement {
	const opts = options.map(([value, label]) => h(b.ed.doc, "option", { text: b.ed.t(label), attrs: { value } }));
	const node = h(b.ed.doc, "select", { cls: "dje-prop-size dje-prop-wide", role }, opts);
	b.syncs.push((s, el) => {
		node.value = read(s, el);
	});
	return node;
}

export function checkField(b: Builder, role: string, label: string, on: Read<boolean>): HTMLElement {
	const box = h(b.ed.doc, "input", { role, attrs: { type: "checkbox" } });
	b.syncs.push((s, el) => {
		box.checked = on(s, el);
	});
	return h(b.ed.doc, "label", { cls: "dje-prop-check" }, [box, b.ed.doc.createTextNode(b.ed.t(label))]);
}

/** A colour button: its face is the colour of the text at the selection (a hatch when there is none). */
export function colorButton(b: Builder, role: string, title: string, open: boolean, read: Read<string | undefined>, attrs: Readonly<Record<string, string>> = {}): HTMLElement {
	const node = h(b.ed.doc, "button", { cls: "dje-prop-swatch", role, attrs: { type: "button", title: b.ed.t(title), "aria-expanded": String(open), ...attrs } });
	b.syncs.push((s, el) => {
		const c = read(s, el);
		/* The colour is the deck's own string; only a plain six-digit code may reach CSS (a value like
		   "000000 url(...)" would make a request). */
		const valid = c !== undefined && /^[0-9a-fA-F]{6}$/.test(c);
		node.style.background = valid ? `#${c}` : "";
		node.classList.toggle("dje-none", !valid);
	});
	return node;
}
