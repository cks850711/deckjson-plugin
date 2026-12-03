/* The cell tab of a table's panel (K20): the style and the borders of the highlighted cells, or of
 * the whole table when nothing is highlighted. Highlighting itself is on the slide (table-cells.ts).
 * Size, bold, italic, colours, alignments and line spacing set the cell's own style; the border
 * buttons draw with the pen (width, colour, dash) on the highlighted range, and the pen alone changes
 * nothing in the deck. The cell tab is for a table that is not being edited in place: the cell
 * editor (K21) brings its own rows for the characters selected inside a cell. */
import { lineSpacingValue, NUM_FIELDS } from "../core/model/text-props";
import { mdOptsOf } from "../core/model/text";
import { BORDER_MODES, applyBorder, penLine, type BorderMode } from "../core/model/table";
import { anchorCell, scopedCells, setCellStyle, type CellSel } from "../core/model/table-cells";
import { isTableEl } from "../core/model/table-structure";
import type { TableCell, TableElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import type { ColorRole, PropsState } from "./props-state";
import { MAX_SIZE_PT, colorRow, fieldRow, panelTarget, sub } from "./props-tabs";
import { button, checkField, numberField, row, unit, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";

/** The table the panel is for, or null. */
const tableOf = (ed: EditorInstance): TableElement | null => {
	const el = panelTarget(ed);
	return el && isTableEl(el) ? el : null;
};

/** The highlight of table `el`, or null when nothing in it is highlighted. */
const selOf = (ed: EditorInstance, el: { id: string }): CellSel | null => (ed.cellSel && ed.cellSel.id === el.id ? ed.cellSel : null);

const firstCell = (ed: EditorInstance, el: Editable): TableCell | undefined => (isTableEl(el) ? anchorCell(el, selOf(ed, el)) : undefined);

/** What the panel was built from, as far as the cell tab is concerned: the highlight. */
export function cellKey(ed: EditorInstance, el: Editable): string {
	return isTableEl(el) && selOf(ed, el) ? JSON.stringify(ed.cellSel) : "";
}

const rangeText = (ed: EditorInstance, s: CellSel): string => {
	const a = `R${String(s.r0 + 1)}C${String(s.c0 + 1)}`;
	return s.r1 === s.r0 && s.c1 === s.c0 ? a : ed.t("{0} 到 {1}", a, `R${String(s.r1 + 1)}C${String(s.c1 + 1)}`);
};

/** A line of explanation that says what the highlight is: kept up to date as cells are merged. */
function scopeNote(b: Builder, role: string, whole: string, some: string): HTMLElement {
	const note = h(b.ed.doc, "div", { cls: "dje-prop-row" });
	const text = unit(b, "");
	text.dataset.role = role;
	note.appendChild(text);
	b.syncs.push((_s, el) => {
		const sel = isTableEl(el) ? selOf(b.ed, el) : null;
		const n = isTableEl(el) ? scopedCells(el, sel).length : 0;
		text.textContent = sel ? b.ed.t(some, n, rangeText(b.ed, sel)) : b.ed.t(whole);
	});
	return note;
}

function pair(b: Builder, role: string, attr: string, items: readonly (readonly [string, string])[], on: (c: TableCell | undefined, v: string) => boolean): HTMLElement {
	return row(b, null, ...items.map(([value, label]) => button(b, { role, title: label, text: b.ed.t(label), attrs: { [attr]: value }, on: (_s, el) => on(firstCell(b.ed, el), value) })));
}

function styleRows(b: Builder, st: PropsState): HTMLElement[] {
	const size = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "font-size", attrs: { type: "number", min: "1", max: String(MAX_SIZE_PT), step: "0.5", title: b.ed.t("字級") } });
	b.syncs.push((_s, el) => {
		if (b.ed.doc.activeElement !== size) size.value = String(firstCell(b.ed, el)?.sizePt || 12);
	});
	const bold = (key: "bold" | "italic", role: string, title: string, text: string): HTMLElement => button(b, { role, title, text, on: (_s, el) => !!firstCell(b.ed, el)?.[key] });
	const none = button(b, { role: "fill-none", title: "無", text: b.ed.t("無"), on: (_s, el) => firstCell(b.ed, el)?.fill == null });
	return [
		fieldRow(b, "字級", size, "pt"),
		fieldRow(b, "行距", numberField(b, "line-spacing", "行距", NUM_FIELDS.lineSpacing, (_s, el) => firstCell(b.ed, el)?.lineSpacing || 1.2), b.ed.t("×字級")),
		row(b, null, bold("bold", "text-bold", "粗體", "B"), bold("italic", "text-italic", "斜體", "I")),
		...colorRow(b, st, "text-color", "文字", "文字顏色", (_s, el) => firstCell(b.ed, el)?.color || "1A1A1A"),
		pair(b, "text-align", "data-align", [["left", "左"], ["center", "中"], ["right", "右"]], (c, v) => (c?.align || "left") === v),
		pair(b, "text-valign", "data-valign", [["top", "上"], ["middle", "中"], ["bottom", "下"]], (c, v) => (c?.valign || "middle") === v),
		...colorRow(b, st, "fill-color", "底色", "底色", (_s, el) => firstCell(b.ed, el)?.fill ?? undefined, [none]),
	];
}

const BORDER_ROWS: readonly (readonly (readonly [BorderMode, string, string])[])[] = [
	[["all", "全部", "所有格線"], ["outer", "外框", "範圍外周"], ["inner", "內部", "範圍內部格線"]],
	[["top", "上", "上框線"], ["bottom", "下", "下框線"], ["left", "左", "左框線"], ["right", "右", "右框線"], ["none", "無", "清除框線"]],
];

function borderRows(b: Builder, st: PropsState): HTMLElement[] {
	const width = numberField(b, "table-pen-width", "線寬（pt）", { min: 0.25, max: 6, step: 0.25 }, () => st.pen.pt);
	const dash = checkField(b, "table-pen-dash", "虛線", () => st.pen.dash);
	dash.title = b.ed.t("虛線框線（匯出 prstDash sysDash）");
	const pen = colorRow(b, st, "table-pen-color", "框線筆", "框線顏色", () => st.pen.color, [width, unit(b, "pt"), dash]);
	const modes = BORDER_ROWS.map((r) => row(b, null, ...r.map(([mode, label, title]) => button(b, { role: "table-border", title, text: b.ed.t(label), attrs: { "data-mode": mode } }))));
	return [
		sub(b, "框線"),
		...pen,
		...modes,
		scopeNote(b, "cell-border-scope", "每一格的四邊各自獨立，線寬與顏色也是；現在套在整張表。相鄰兩格的共用邊會自動同步，所以畫布上看到的就是匯出結果。", "每一格的四邊各自獨立，線寬與顏色也是；現在套在反白的 {0} 格（{1}）。相鄰兩格的共用邊會自動同步，所以畫布上看到的就是匯出結果。"),
	];
}

/** The rows of the cell tab. */
export function cellsRows(b: Builder, st: PropsState, _el: Editable): HTMLElement[] {
	return [
		sub(b, "儲存格樣式"),
		scopeNote(b, "cell-scope", "現在改的是整張表。在表格裡拖曳反白幾格，下面的字級、行距、粗斜體、文字色、對齊、底色與框線就只套那幾格。", "現在改的是反白的 {0} 格（{1}）。點畫布別的地方取消反白，就回到整張表。"),
		...styleRows(b, st),
		...borderRows(b, st),
		sub(b, "合併"),
		row(b, null, unit(b, b.ed.t("在表格裡拖曳，反白要合併的那幾格，按反白框旁浮出來的「合併儲存格」。反白單一一個已經合併的格子，那顆鈕會變成「取消合併」。搬動整張表請抓最外圈的邊框。"))),
	];
}

/** Changes the cells the style reaches (the highlight, or all) as one undo step and draws again. */
function onCells(ed: EditorInstance, fn: (cell: TableCell) => void): void {
	mutate(ed, (el) => {
		if (isTableEl(el)) for (const c of scopedCells(el, selOf(ed, el))) fn(c);
	});
}

const ALIGNS = ["left", "center", "right"];
const VALIGNS = ["top", "middle", "bottom"];

/** What a pressed button of the cell tab does; false for any other button (or when the panel is not a
 *  table's). Bold and italic switch every cell to the opposite of what the first one has. */
export function cellPressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	const table = tableOf(ed);
	if (!table) return false;
	const first = anchorCell(table, selOf(ed, table));
	const md = mdOptsOf(ed.deck);
	if (role === "text-bold" || role === "text-italic") {
		const key = role === "text-bold" ? "bold" : "italic";
		const v = !first?.[key];
		onCells(ed, (c) => setCellStyle(c, key, v, md));
	} else if (role === "text-align" && ALIGNS.includes(node.dataset.align ?? "")) {
		const a = node.dataset.align ?? "left";
		onCells(ed, (c) => void (c.align = a));
	} else if (role === "text-valign" && VALIGNS.includes(node.dataset.valign ?? "")) {
		const v = node.dataset.valign ?? "middle";
		onCells(ed, (c) => void (c.valign = v));
	} else if (role === "fill-none") onCells(ed, (c) => void (c.fill = null));
	else if (role === "table-border") {
		const mode = BORDER_MODES.find((m) => m === node.dataset.mode);
		if (!mode) return true;
		const sel = selOf(ed, table);
		const line = mode === "none" ? null : penLine(ed.propsState.pen);
		mutate(ed, (el) => {
			if (isTableEl(el)) applyBorder(el, sel, mode, line);
		});
	} else return false;
	return true;
}

/** Sets the colour the palette was open for, for a table; false when the role is not one of its own. */
export function cellColor(ed: EditorInstance, role: ColorRole, hex: string | undefined): boolean {
	if (role === "table-pen-color") {
		if (hex) ed.propsState.pen.color = hex;
		return true;
	}
	if (!tableOf(ed) || (role !== "text-color" && role !== "fill-color")) return false;
	const md = mdOptsOf(ed.deck);
	if (role === "fill-color") onCells(ed, (c) => void (c.fill = hex ?? null));
	else if (hex) onCells(ed, (c) => setCellStyle(c, "color", hex, md));
	return true;
}

/** A changed field of the cell tab: the size and the line spacing of the cells, and the pen. `restore`
 *  puts a refused value back. False for any other field. */
export function cellChange(ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement, restore: (ed: EditorInstance) => void): boolean {
	const role = node.dataset.role;
	const pen = ed.propsState.pen;
	if (role === "table-pen-width") {
		pen.pt = Math.max(0.25, parseFloat(node.value) || 0.75);
		node.value = String(pen.pt);
		return true;
	}
	if (role === "table-pen-dash") {
		pen.dash = node instanceof ed.win.HTMLInputElement && node.checked;
		return true;
	}
	if (!tableOf(ed)) return false;
	if (role === "font-size") {
		const v = Number(node.value);
		if (!Number.isFinite(v) || v <= 0 || node.value.trim() === "") restore(ed);
		else {
			const md = mdOptsOf(ed.deck);
			const size = Math.min(MAX_SIZE_PT, v);
			onCells(ed, (c) => setCellStyle(c, "sizePt", size, md));
		}
		return true;
	}
	if (role !== "line-spacing") return false;
	const v = lineSpacingValue(node.value);
	onCells(ed, (c) => {
		if (v === undefined) delete c.lineSpacing;
		else c.lineSpacing = v;
	});
	return true;
}
