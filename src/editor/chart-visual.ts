/* Draws the visual page of the chart window (C02) from the description the core makes of the chart's
 * option (core chart-form.ts): sections of rows of fields, hints and series names, and the notes. Every
 * field carries `data-role="chart-field"` and the attributes the comparison harness reads: its key
 * (section, row, type and name in their Chinese source text, so a key is the same in any language),
 * and what it is. The page is drawn again whenever the option it shows was changed some other way. */
import { buildChartForm, fillText, type Field, type Item, type Note, type NotePart, type Raw, type Section, type Text } from "../core/model/chart-form";
import { usualLargest } from "../core/export/chart-bubble-size";
import { nativeChartOk } from "../core/model/chart";
import type { ChartElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { keepFocus } from "./keep-focus";
import { buildPalette, seedPalette } from "./palette";
import { chartTarget, formKey, optionOf, type ChartUi } from "./chart-state";
import { holding } from "./typed-field";

/** Translates a text of the form: its Chinese source with the places filled (a name the person wrote is kept as it is). */
export function tr(ed: EditorInstance, t: Text | Raw): string {
	if (typeof t === "string") return ed.t(t);
	if ("raw" in t) return t.raw;
	const [src, ...args] = t;
	return ed.t(src, ...args.map((a) => (typeof a === "object" ? tr(ed, a) : a)));
}

/** Whether the chart is set to export natively and can. */
export const isNative = (el: ChartElement): boolean => !!el.native && nativeChartOk(optionOf(el));

const pngTag = (ed: EditorInstance): HTMLElement => h(ed.doc, "span", { cls: "dje-chart-png", text: ed.t("僅 PNG"), attrs: { title: ed.t("此設定沒有 PowerPoint 原生圖表的對應，只有 PNG 匯出會呈現") } });

function control(ed: EditorInstance, f: Field): HTMLInputElement | HTMLSelectElement | HTMLButtonElement {
	const d = ed.doc;
	if (f.type === "check") {
		const box = h(d, "input", { attrs: { type: "checkbox" } });
		box.checked = f.value;
		return box;
	}
	if (f.type === "color") return h(d, "button", { cls: "dje-chart-swatch", attrs: { type: "button" } });
	if (f.type === "select") {
		const sel = h(d, "select", { cls: "dje-chart-select" }, f.options.map(([value, label]) => h(d, "option", { text: tr(ed, label), attrs: { value } })));
		sel.value = f.value;
		return sel;
	}
	const box = h(d, "input", { cls: "dje-prop-size", attrs: { type: f.type === "number" ? "number" : "text" } });
	box.style.width = `${String(f.width)}px`;
	if (f.type === "number") {
		for (const [k, v] of [["min", f.min], ["max", f.max], ["step", f.step]] as const) if (v !== undefined) box.setAttribute(k, String(v));
		if (f.placeholder !== undefined) box.placeholder = tr(ed, f.placeholder);
		box.value = f.shown;
	} else box.value = f.value;
	return box;
}

/** The node of one field with what goes around it (its label, its unit, the PNG-only mark) and the key it is found by. */
function fieldNodes(ed: EditorInstance, sec: string, row: string, key: string, f: Field): HTMLElement[] {
	const d = ed.doc;
	const node = control(ed, f);
	node.dataset.role = "chart-field";
	Object.assign(node.dataset, { key, sec, row, type: f.type, name: fillText(f.name) });
	if (f.png) node.dataset.png = "true";
	const title = f.off ? f.reason : f.tip;
	if (title !== null) node.title = tr(ed, title);
	/* a list and a field without a name of its own have no label beside them: they are named after their row */
	else if (f.type === "select" || f.name === "") node.setAttribute("aria-label", tr(ed, fillText(f.name) || row || sec));
	if (f.off) node.disabled = true;
	if (f.type === "color") {
		node.style.background = `#${f.value}`;
		/* a swatch has no face to read: its title names the field first */
		node.title = [fillText(f.name), title ?? ""].filter(Boolean).map((s) => tr(ed, s)).join("\n");
		return f.labelled ? [h(d, "span", { cls: "dje-chart-field" }, [h(d, "label", { text: tr(ed, f.name) }), node])] : [node];
	}
	const text = f.name === "" ? [] : [d.createTextNode(tr(ed, f.name))];
	if (f.type === "check") {
		const label = h(d, "label", { cls: "dje-chart-check", ...(title !== null ? { attrs: { title: tr(ed, title) } } : {}) }, [node, ...text, ...(f.png ? [pngTag(ed)] : [])]);
		return [label];
	}
	const out: HTMLElement[] = [];
	if (f.type !== "select" && f.name !== "") out.push(h(d, "label", { text: tr(ed, f.name) }));
	out.push(node);
	if (f.type === "number" && f.unit) out.push(h(d, "span", { cls: "dje-prop-unit", text: f.unit }));
	if (f.png) out.push(pngTag(ed));
	/* one piece, so that the row wraps between fields and never between a label and its field (K81) */
	return out.length > 1 ? [h(d, "span", { cls: "dje-chart-field" }, out)] : out;
}

function noteNode(ed: EditorInstance, sec: string, n: Note): HTMLElement {
	const d = ed.doc;
	const kids = n.parts.map((p): Node => {
		if (typeof p === "string" || Array.isArray(p)) return d.createTextNode(tr(ed, p as Text));
		const part = p as Exclude<NotePart, Text>;
		if ("b" in part) return h(d, "b", { text: tr(ed, part.b) });
		if ("code" in part) return h(d, "code", { text: part.code });
		return part.mark === "br" ? d.createElement("br") : pngTag(ed);
	});
	return h(d, "div", { cls: `dje-chart-${n.cls}`, role: "chart-note", attrs: { "data-sec": sec } }, kids);
}

/** Whether an item can be told from its own text. One that cannot (a colour, a list, a size after a title) is about what is before it. */
const namesItself = (it: Item): boolean => it.type === "rowname" || (it.type === "color" ? !!it.labelled : it.type !== "hint" && fillText(it.name) !== "");

/** Whether a group needs the whole width of the row: a text box, a sentence, or a list after a number or a colour. */
const isWide = (g: readonly Item[]): boolean => g.some((it, i) => it.type === "text" || it.type === "hint" || (it.type === "select" && ["number", "color"].includes(g[i - 1]?.type ?? "")));

/** The items of a row in the groups that stay on one line; the row wraps between them only (K91). */
function groupsOf(items: readonly Item[]): Item[][] {
	const out: Item[][] = [];
	for (const it of items) {
		const last = out[out.length - 1];
		if (!last || namesItself(it)) out.push([it]);
		else last.push(it);
	}
	return out;
}

function rowNode(ed: EditorInstance, ui: ChartUi, sec: string, items: Item[], seen: Map<string, number>): HTMLElement {
	let row = "";
	const groups = groupsOf(items).map((g) => {
		if (g[0]?.type === "rowname") row = fillText(g[0].name);
		return h(ed.doc, "div", { cls: `dje-chart-group${isWide(g) ? " dje-chart-wide" : ""}` }, groupNodes(ed, ui, sec, row, g, seen));
	});
	return h(ed.doc, "div", { cls: "dje-chart-row" }, groups);
}

function groupNodes(ed: EditorInstance, ui: ChartUi, sec: string, row: string, items: readonly Item[], seen: Map<string, number>): HTMLElement[] {
	const d = ed.doc;
	const kids: HTMLElement[] = [];
	for (const it of items) {
		if (it.type === "rowname") {
			const name = tr(ed, it.name);
			kids.push(h(d, "span", { cls: "dje-chart-rowname", text: name, attrs: { title: name } }));
		} else if (it.type === "hint") {
			kids.push(h(d, "span", { cls: "dje-prop-unit", role: "chart-hint", text: tr(ed, it.text), attrs: { "data-sec": sec } }));
		} else {
			const base = [sec, row, it.type, fillText(it.name)].filter((x, i) => i !== 1 || x).join("|");
			const n = (seen.get(base) ?? 0) + 1;
			seen.set(base, n);
			const key = n > 1 ? `${base}#${String(n)}` : base;
			ui.fields.set(key, it);
			kids.push(...fieldNodes(ed, sec, row, key, it));
		}
	}
	return kids;
}

function sectionNodes(ed: EditorInstance, ui: ChartUi, s: Section, seen: Map<string, number>): HTMLElement[] {
	const sec = fillText(s.title);
	return [h(ed.doc, "div", { cls: "dje-chart-sec", text: tr(ed, s.title) }), ...s.rows.map((r) => rowNode(ed, ui, sec, r, seen)), ...s.notes.map((n) => noteNode(ed, sec, n))];
}

/** Puts the palette under the row of the colour field it is open for; closes it when that field is gone. */
function placePalette(ed: EditorInstance, ui: ChartUi): void {
	if (ui.palette === null) return;
	const field = ui.fields.get(ui.palette);
	const swatch = Array.from(ui.vis.querySelectorAll<HTMLElement>('[data-role="chart-field"]')).find((n) => n.dataset.key === ui.palette);
	const line = swatch?.closest(".dje-chart-row");
	if (!field || field.type !== "color" || !line) {
		ui.palette = null;
		return;
	}
	const pal = buildPalette(ed.doc, { tab: ed.propsState.paletteTab, t: ed.t });
	seedPalette(pal, field.value);
	line.after(pal);
}

/** Draws the visual page for the chart the window is for. */
export function drawVisual(ed: EditorInstance, ui: ChartUi): void {
	const el = chartTarget(ed, ui);
	/* A field that is being typed in stays (typed-field.ts). */
	if (!el || holding(ed, ui.vis)) return;
	keepFocus(ed, ui.vis, el.id, () => fillVisual(ed, ui, el), true);
}

function fillVisual(ed: EditorInstance, ui: ChartUi, el: ChartElement): void {
	const form = buildChartForm(optionOf(el), { nat: isNative(el), stack: ed.t("總計"), item: (n) => ed.t("項目 {0}", n), bubble: (op) => usualLargest(op, el) });
	ui.fields = new Map();
	const seen = new Map<string, number>();
	const scroll = ui.vis.scrollTop;
	ui.vis.replaceChildren(...form.sections.flatMap((s) => sectionNodes(ed, ui, s, seen)));
	placePalette(ed, ui);
	ui.vis.scrollTop = scroll;
	ui.key = formKey(el);
}
