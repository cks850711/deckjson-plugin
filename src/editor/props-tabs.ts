/* Which tabs an element's property panel has and what the text ones hold (K15). The tabs follow the
 * reference implementation's: layout (props-layout.ts), text (size, line spacing, styles, colours,
 * alignment, inset, no-wrap, direction), structure (a table's plus buttons, props-table.ts), cells (the style
 * and borders of a table's highlighted cells, props-cells.ts), paragraph (spacing, font, outline, glow, lists, space
 * before and after) and effects (props-effects.ts). Rows that exist only when a style is on (the
 * outline's colour and width, the list's indent) are part of the build, so the panel is built again
 * when that changes (props.ts keeps the key). */
import { BULLET_INDENT, VERT_MODES } from "../core/model/constants";
import { PANEL_TYPES, layoutKind } from "../core/model/layout-props";
import { isLineEl } from "../core/model/shapes";
import { NUM_FIELDS } from "../core/model/text-props";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { buildPalette, seedPalette } from "./palette";
import { alignRow, button, checkField, colorButton, numberField, row, selectField, textField, unit, type Builder, type Label } from "./props-widgets";
import type { ColorRole, PanelTab, PropsState } from "./props-state";
import type { PanelRun } from "../core/model/runs";
import { canEditText, formatTarget, type Editable } from "./text-edit";

export const MAX_SIZE_PT = 1000;

const DIRECTIONS: Readonly<Record<string, string>> = {
	eaVert: "直書（中日韓）",
	vert: "旋轉 90°（順時針）",
	vert270: "旋轉 270°（逆時針）",
	mongolianVert: "蒙文直書",
};

/** The tabs in the order they are built; layout is shown first through CSS (editor.css). */
const TABS: readonly PanelTab[] = ["content", "layout", "structure", "cells", "paragraph", "effects"];
/** A picture's or a video's tabs, built layout first (what it opens on; it has no text to be taken first by K14's tests). */
const IMAGE_TABS: readonly PanelTab[] = ["layout", "content", "effects"];

/** The element the panel is for: the one selected (or being edited), of a kind that has a panel. */
export function panelTarget(ed: EditorInstance): Editable | null {
	const text = formatTarget(ed);
	if (text || ed.textEdit) return text;
	const [only, ...rest] = ed.selected();
	return only && !rest.length && PANEL_TYPES.includes(String(only.type)) ? only : null;
}

/** The elements the panel is for when two or more are selected (a group counts as its members), else
 *  null. Not while text is edited: that is one element. */
export function multiTarget(ed: EditorInstance): Editable[] | null {
	if (ed.textEdit) return null;
	const all = ed.selected();
	return all.length > 1 ? all : null;
}

/** The tabs an element has: text boxes and shapes all four, the others only the pages that have
 *  something for them (a table has no link and no shadow; a line has its colour on the content tab). */
export function availableTabs(el: Editable): readonly PanelTab[] {
	if (canEditText(el)) return TABS.filter((t) => t !== "structure" && t !== "cells");
	const k = layoutKind(el);
	return (el.type === "image" || el.type === "video" || el.type === "chart" ? IMAGE_TABS : TABS).filter((t) => t === "layout" || (t === "content" && (isLineEl(el) || el.type === "image" || el.type === "video" || el.type === "chart")) || ((t === "structure" || t === "cells") && el.type === "table") || (t === "effects" && (k.link || k.shadow)));
}

/** The tab shown now: the one chosen if the element has it, else the layout tab for a press on the
 *  slide, else the text tab (also while the text is edited). */
export function shownTab(ed: EditorInstance, el: Editable): PanelTab {
	const st = ed.propsState;
	const tabs = availableTabs(el);
	if (st.tab && tabs.includes(st.tab)) return st.tab;
	/* A picture opens on its layout tab as it does in the reference; its picture tab is for crop and the like. */
	if (!tabs.includes("content") || el.type === "image" || el.type === "video" || el.type === "chart") return "layout";
	return st.clicked && !ed.textEdit ? "layout" : "content";
}

export function tabBar(b: Builder, shown: PanelTab, tabs: readonly PanelTab[], kind: string): HTMLElement {
	const names: Record<PanelTab, string> = { layout: "版面", content: kind === "shape" ? "形狀" : kind === "image" ? "圖片" : kind === "video" ? "影片" : kind === "chart" ? "圖表" : "文字", structure: "表格", cells: "儲存格", paragraph: "段落", effects: "效果" };
	const buttons = tabs.map((tab) =>
		h(b.ed.doc, "button", { cls: `dje-prop-tab${tab === shown ? " dje-on" : ""}`, role: "prop-tab", text: b.ed.t(names[tab]), attrs: { type: "button", "data-tab": tab, "aria-selected": String(tab === shown) } }),
	);
	return h(b.ed.doc, "div", { cls: "dje-prop-tabs" }, buttons);
}

/** A colour row; the palette opens right below it when its button was the one pressed. `index` tells
 *  apart the rows of one role (the stops of a gradient). The palette starts from the colour the field
 *  has now: it is put in by the first sync after the build, so what is typed in it stays. */
export function colorRow(b: Builder, st: PropsState, role: ColorRole, label: Label, title: string, read: (s: PanelRun, el: Editable) => string | undefined, extra: HTMLElement[] = [], index = 0): HTMLElement[] {
	const open = st.palette?.role === role && st.palette.index === index;
	const swatch = colorButton(b, role, title, open, read, role === "grad-stop-color" ? { "data-index": String(index) } : {});
	const r = row(b, label, swatch, ...extra);
	if (!open) return [r];
	const pal = buildPalette(b.ed.doc, { tab: st.paletteTab, t: b.ed.t });
	let seeded = false;
	b.syncs.push((s, el) => {
		if (seeded) return;
		seeded = true;
		seedPalette(pal, read(s, el));
	});
	return [r, pal];
}

export function fieldRow(b: Builder, label: string, field: HTMLElement, unitText?: string): HTMLElement {
	return row(b, label, field, ...(unitText ? [unit(b, unitText)] : []));
}

function styleButtons(b: Builder): HTMLElement {
	const t = (role: string, title: string, text: string, key: "bold" | "italic" | "underline" | "strike" | "sup" | "sub"): HTMLElement => button(b, { role, title, text, on: (s) => !!s[key] });
	return row(
		b,
		null,
		t("text-bold", "粗體", "B", "bold"),
		t("text-italic", "斜體", "I", "italic"),
		t("text-underline", "底線", "U", "underline"),
		t("text-strike", "刪除線", "S", "strike"),
		t("text-sup", "上標", "x²", "sup"),
		t("text-sub", "下標", "x₂", "sub"),
	);
}

function segment(b: Builder, label: string | null, role: string, attr: string, items: readonly (readonly [string, string])[], on: (s: PanelRun, el: Editable, v: string) => boolean): HTMLElement {
	const kids = items.map(([value, name]) => button(b, { role, title: name, text: b.ed.t(name), attrs: { [attr]: value }, on: (s, el) => on(s, el, value) }));
	return label === null ? row(b, null, ...kids) : alignRow(b, label, ...kids);
}

export function contentRows(b: Builder, st: PropsState): HTMLElement[] {
	const size = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "font-size", attrs: { type: "number", min: "1", max: String(MAX_SIZE_PT), step: "0.5", title: b.ed.t("字級") } });
	b.syncs.push((s) => {
		if (b.ed.viewDoc.activeElement !== size) size.value = String(s.sizePt);
	});
	const none = button(b, { role: "text-highlight-none", title: "無", text: b.ed.t("無"), on: (s) => s.highlight === undefined });
	return [
		fieldRow(b, "字級", size, "pt"),
		fieldRow(b, "行距", numberField(b, "line-spacing", "行距", NUM_FIELDS.lineSpacing, (_s, el) => el.lineSpacing || 1.2), b.ed.t("×字級")),
		styleButtons(b),
		...colorRow(b, st, "text-color", "文字\u0004color", "文字顏色", (s) => s.color),
		...colorRow(b, st, "text-highlight", "高亮", "高亮", (s) => s.highlight, [none]),
		segment(b, "水平", "text-align", "data-align", [["left", "左"], ["center", "中"], ["right", "右"]], (s, _el, v) => s.align === v),
		segment(b, "垂直", "text-valign", "data-valign", [["top", "上"], ["middle", "中"], ["bottom", "下"]], (_s, el, v) => (el.valign || "top") === v),
		fieldRow(b, "內距", numberField(b, "text-inset", "內距", NUM_FIELDS.inset, (_s, el) => el.inset || 0), "pt"),
		row(b, null, checkField(b, "no-wrap", "不自動換行", (_s, el) => !!el.nowrap)),
		row(b, "文字方向", selectField(b, "text-direction", [["", "橫書"], ...Object.keys(VERT_MODES).map((k): [string, string] => [k, DIRECTIONS[k] ?? k])], (_s, el) => el.vert ?? "")),
	];
}

function levelRow(b: Builder): HTMLElement {
	const where = unit(b, "");
	b.syncs.push((s) => {
		where.textContent = b.ed.t("層級 {0}（每層 {1}pt）", (s.bullet?.level ?? 0) + 1, BULLET_INDENT);
	});
	const step = (dir: string, text: string, title: string): HTMLElement => button(b, { role: "bullet-level", title, text, attrs: { "data-dir": dir } });
	return row(b, "縮排", step("out", "−", "減少縮排層級"), step("in", "＋", "增加縮排層級"), where);
}

function styleExtras(b: Builder, st: PropsState, s: PanelRun): HTMLElement[] {
	const out: HTMLElement[] = [];
	if (s.outline) {
		out.push(...colorRow(b, st, "outline-color", "描邊色", "描邊色", (r) => r.outline?.color ?? "FFFFFF"));
		out.push(fieldRow(b, "描邊寬", numberField(b, "outline-width", "描邊寬", NUM_FIELDS.outlineWidth, (r) => r.outline?.size ?? 1), "pt"));
	}
	if (s.glow) {
		out.push(...colorRow(b, st, "glow-color", "輝光色", "輝光色", (r) => r.glow?.color ?? "FFFF00"));
		out.push(fieldRow(b, "輝光徑", numberField(b, "glow-size", "輝光徑", NUM_FIELDS.glowSize, (r) => r.glow?.size ?? 8), "pt"));
	}
	return out;
}

export const sub = (b: Builder, text: string): HTMLElement => h(b.ed.doc, "div", { cls: "dje-prop-sub", text: b.ed.t(text) });

export function paragraphRows(b: Builder, st: PropsState, s: PanelRun): HTMLElement[] {
	return [
		sub(b, "字元進階"),
		fieldRow(b, "字距", numberField(b, "char-spacing", "字距", NUM_FIELDS.charSpacing, (r) => r.charSpacing ?? 0), "pt"),
		row(b, "字型", textField(b, "font-face", "字型", "沿用全域", (r) => r.fontFace ?? "")),
		row(b, null, checkField(b, "text-outline", "描邊", (r) => !!r.outline), checkField(b, "text-glow", "輝光", (r) => !!r.glow)),
		...styleExtras(b, st, s),
		sub(b, "段落"),
		segment(b, null, "bullet-type", "data-type", [["none", "無"], ["bullet", "• 符號"], ["number", "1. 編號"]], (r, _el, v) => (r.bullet?.type ?? "none") === v),
		...(s.bullet ? [levelRow(b)] : []),
		fieldRow(b, "段前", numberField(b, "para-before", "段前", NUM_FIELDS.spaceBefore, (r) => r.spaceBefore ?? 0), "pt"),
		fieldRow(b, "段後", numberField(b, "para-after", "段後", NUM_FIELDS.spaceAfter, (r) => r.spaceAfter ?? 0), "pt"),
	];
}
