/* What each tab of a text box's property panel holds (K15). The tabs follow the reference
 * implementation's: layout (fit to text; position and size come with K16), text (size, line spacing,
 * styles, colours, alignment, inset, no-wrap, direction), paragraph (spacing, font, outline, glow,
 * lists, space before and after) and effects (K16). Rows that exist only when a style is on (the
 * outline's colour and width, the list's indent) are part of the build, so the panel is built again
 * when that changes (props.ts keeps the key). */
import { BULLET_INDENT, VERT_MODES } from "../core/model/constants";
import { NUM_FIELDS } from "../core/model/text-props";
import { h } from "./dom";
import { buildPalette } from "./palette";
import { button, checkField, colorButton, numberField, row, selectField, textField, unit, type Builder } from "./props-widgets";
import type { ColorRole, PanelTab, PropsState } from "./props-state";
import type { PanelRun } from "../core/model/runs";
import type { Editable } from "./text-edit";

export const MAX_SIZE_PT = 1000;

const DIRECTIONS: Readonly<Record<string, string>> = {
	eaVert: "直書（中日韓）",
	vert: "旋轉 90°（順時針）",
	vert270: "旋轉 270°（逆時針）",
	mongolianVert: "蒙文直書",
};

/** The tabs in the order they are built; layout is shown first through CSS (editor.css). */
const TABS: readonly PanelTab[] = ["content", "layout", "paragraph", "effects"];

export function tabBar(b: Builder, st: PropsState, shape: boolean): HTMLElement {
	const names: Record<PanelTab, string> = { layout: "版面", content: shape ? "形狀" : "文字", paragraph: "段落", effects: "效果" };
	const tabs = TABS.map((tab) =>
		h(b.ed.doc, "button", { cls: `dje-prop-tab${tab === st.tab ? " dje-on" : ""}`, role: "prop-tab", text: b.ed.t(names[tab]), attrs: { type: "button", "data-tab": tab, "aria-selected": String(tab === st.tab) } }),
	);
	return h(b.ed.doc, "div", { cls: "dje-prop-tabs" }, tabs);
}

/** A colour row; the palette opens right below it when its button was the one pressed. */
function colorRow(b: Builder, st: PropsState, role: ColorRole, label: string, title: string, read: (s: PanelRun) => string | undefined, extra: HTMLElement[] = []): HTMLElement[] {
	const open = st.palette === role;
	const r = row(b, label, colorButton(b, role, title, open, read), ...extra);
	return open ? [r, buildPalette(b.ed.doc)] : [r];
}

function fieldRow(b: Builder, label: string, field: HTMLElement, unitText?: string): HTMLElement {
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

function segment(b: Builder, role: string, attr: string, items: readonly (readonly [string, string])[], on: (s: PanelRun, el: Editable, v: string) => boolean): HTMLElement {
	return row(b, null, ...items.map(([value, label]) => button(b, { role, title: label, text: b.ed.t(label), attrs: { [attr]: value }, on: (s, el) => on(s, el, value) })));
}

export function contentRows(b: Builder, st: PropsState): HTMLElement[] {
	const size = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "font-size", attrs: { type: "number", min: "1", max: String(MAX_SIZE_PT), step: "0.5", title: b.ed.t("字級") } });
	b.syncs.push((s) => {
		if (b.ed.doc.activeElement !== size) size.value = String(s.sizePt);
	});
	const none = button(b, { role: "text-highlight-none", title: "無", text: b.ed.t("無"), on: (s) => s.highlight === undefined });
	return [
		fieldRow(b, "字級", size, "pt"),
		fieldRow(b, "行距", numberField(b, "line-spacing", "行距", NUM_FIELDS.lineSpacing, (_s, el) => el.lineSpacing || 1.2), b.ed.t("×字級")),
		styleButtons(b),
		...colorRow(b, st, "text-color", "文字", "文字顏色", (s) => s.color),
		...colorRow(b, st, "text-highlight", "高亮", "高亮", (s) => s.highlight, [none]),
		segment(b, "text-align", "data-align", [["left", "左"], ["center", "中"], ["right", "右"]], (s, _el, v) => s.align === v),
		segment(b, "text-valign", "data-valign", [["top", "上"], ["middle", "中"], ["bottom", "下"]], (_s, el, v) => (el.valign || "top") === v),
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

const sub = (b: Builder, text: string): HTMLElement => h(b.ed.doc, "div", { cls: "dje-prop-sub", text: b.ed.t(text) });

export function paragraphRows(b: Builder, st: PropsState, s: PanelRun): HTMLElement[] {
	return [
		sub(b, "字元進階"),
		fieldRow(b, "字距", numberField(b, "char-spacing", "字距", NUM_FIELDS.charSpacing, (r) => r.charSpacing ?? 0), "pt"),
		row(b, "字型", textField(b, "font-face", "字型", "沿用全域", (r) => r.fontFace ?? "")),
		row(b, null, checkField(b, "text-outline", "描邊", (r) => !!r.outline), checkField(b, "text-glow", "輝光", (r) => !!r.glow)),
		...styleExtras(b, st, s),
		sub(b, "段落"),
		segment(b, "bullet-type", "data-type", [["none", "無"], ["bullet", "• 符號"], ["number", "1. 編號"]], (r, _el, v) => (r.bullet?.type ?? "none") === v),
		...(s.bullet ? [levelRow(b)] : []),
		fieldRow(b, "段前", numberField(b, "para-before", "段前", NUM_FIELDS.spaceBefore, (r) => r.spaceBefore ?? 0), "pt"),
		fieldRow(b, "段後", numberField(b, "para-after", "段後", NUM_FIELDS.spaceAfter, (r) => r.spaceAfter ?? 0), "pt"),
	];
}

export function layoutRows(b: Builder, el: Editable): HTMLElement[] {
	if (el.type !== "text") return [];
	const title = b.ed.t("把框縮放到剛好裝下文字：橫書調高、直書調寬");
	return [row(b, null, h(b.ed.doc, "button", { cls: "dje-prop-btn", role: "fit-content", text: b.ed.t("貼合內容"), attrs: { type: "button", title, "aria-label": title } }))];
}
