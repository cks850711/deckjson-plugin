/* The cell tab of a table's panel (K20): the style and the borders of the highlighted cells, or of
 * the whole table when nothing is highlighted. Highlighting itself is on the slide (table-cells.ts).
 * Size, bold, italic, colours, alignments and line spacing set the cell's own style; the border
 * buttons draw with the pen (width, colour, dash) on the highlighted range, and the pen alone changes
 * nothing in the deck. While one cell is edited in place (K21) the same rows reach that cell, and the
 * characters selected inside it when there are any (with the rows for superscript, underline,
 * highlight and clear format, which only exist for characters). */
import { clearFormat, highlightToggle, probeRun } from "../core/model/cell-text";
import { lineSpacingValue, NUM_FIELDS, toggleRun, type ToggleKind } from "../core/model/text-props";
import { mdOptsOf } from "../core/model/text";
import { BORDER_MODES, applyBorder, penLine, type BorderMode } from "../core/model/table";
import { anchorCell, normalizeCellSel, scopedCells, setCellStyle, type CellSel } from "../core/model/table-cells";
import { isTableEl } from "../core/model/table-structure";
import type { Run, TableCell, TableElement } from "../core/model/types";
import { cellSelection, changeCell, commitCellEdit, formatCellSelection, liveCell } from "./cell-edit";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import type { ColorRole, PropsState } from "./props-state";
import { MAX_SIZE_PT, colorRow, fieldRow, panelTarget, sub } from "./props-tabs";
import { alignRow, button, checkField, numberField, row, unit, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";
import { isInput } from "./realm";

/** The table the panel is for, or null. */
const tableOf = (ed: EditorInstance): TableElement | null => {
	const el = panelTarget(ed);
	return el && isTableEl(el) ? el : null;
};

/** The cell being edited in place when it is in table `el`, else null. */
const editedAt = (ed: EditorInstance, el: { id: string }): { r: number; c: number } | null => (ed.cellEdit && ed.cellEdit.id === el.id ? ed.cellEdit : null);

/** The cells the controls reach: the one being edited, else the highlight of table `el` (null: none). */
export const selOf = (ed: EditorInstance, el: Editable): CellSel | null => {
	const at = editedAt(ed, el);
	if (at && isTableEl(el)) return normalizeCellSel(el, at.r, at.c, at.r, at.c);
	return ed.cellSel && ed.cellSel.id === el.id ? ed.cellSel : null;
};

const firstCell = (ed: EditorInstance, el: Editable): TableCell | undefined => (isTableEl(el) ? anchorCell(el, selOf(ed, el)) : undefined);

/** Whether characters (not just a caret) are selected in the cell being edited. */
const hasChars = (ed: EditorInstance): boolean => {
	const s = ed.cellEdit ? cellSelection(ed) : null;
	return !!s && s.o1 > s.o0;
};

/** The run of the selected characters while some are selected in the cell being edited, else null. */
const probeOf = (ed: EditorInstance, el: Editable): Run | null => {
	const cell = firstCell(ed, el);
	return cell && editedAt(ed, el) ? probeRun(liveCell(ed, cell), cellSelection(ed)) : null;
};

/** The size, weight and colour the controls show: of the selected characters, else of the cell. */
function textStyle(ed: EditorInstance, el: Editable): { sizePt: number; bold: boolean; italic: boolean; color: string } {
	const src = probeOf(ed, el) ?? firstCell(ed, el);
	return { sizePt: src?.sizePt || 12, bold: !!src?.bold, italic: !!src?.italic, color: src?.color || "1A1A1A" };
}

/** What the panel was built from, as far as the cell tab is concerned: the highlight. */
export function cellKey(ed: EditorInstance, el: Editable): string {
	if (!isTableEl(el)) return "";
	const at = editedAt(ed, el);
	if (at) return JSON.stringify(["edit", at.r, at.c, hasChars(ed)]);
	return selOf(ed, el) ? JSON.stringify(ed.cellSel) : "";
}

const rangeText = (ed: EditorInstance, s: CellSel): string => {
	const a = `R${String(s.r0 + 1)}C${String(s.c0 + 1)}`;
	return s.r1 === s.r0 && s.c1 === s.c0 ? a : ed.t("{0} 到 {1}", a, `R${String(s.r1 + 1)}C${String(s.c1 + 1)}`);
};

/** A line of explanation that says what the highlight is: kept up to date as cells are merged. */
function scopeNote(b: Builder, role: string, whole: string, some: string, edited?: readonly [string, string]): HTMLElement {
	const note = h(b.ed.doc, "div", { cls: "dje-prop-row" });
	const text = unit(b, "");
	text.dataset.role = role;
	note.appendChild(text);
	b.syncs.push((_s, el) => {
		const sel = isTableEl(el) ? selOf(b.ed, el) : null;
		const n = isTableEl(el) ? scopedCells(el, sel).length : 0;
		const at = edited ? editedAt(b.ed, el) : null;
		if (at && edited) text.textContent = b.ed.t(hasChars(b.ed) ? edited[0] : edited[1], at.r + 1, at.c + 1);
		else text.textContent = sel ? b.ed.t(some, n, rangeText(b.ed, sel)) : b.ed.t(whole);
	});
	return note;
}

function pair(b: Builder, label: string, role: string, attr: string, items: readonly (readonly [string, string])[], on: (c: TableCell | undefined, v: string) => boolean): HTMLElement {
	return alignRow(b, label, ...items.map(([value, name]) => button(b, { role, title: name, text: b.ed.t(name), attrs: { [attr]: value }, on: (_s, el) => on(firstCell(b.ed, el), value) })));
}

function styleRows(b: Builder, st: PropsState): HTMLElement[] {
	const size = h(b.ed.doc, "input", { cls: "dje-prop-size", role: "font-size", attrs: { type: "number", min: "1", max: String(MAX_SIZE_PT), step: "0.5", title: b.ed.t("字級") } });
	b.syncs.push((_s, el) => {
		if (b.ed.viewDoc.activeElement !== size) size.value = String(textStyle(b.ed, el).sizePt);
	});
	const bold = (key: "bold" | "italic", role: string, title: string, text: string): HTMLElement => button(b, { role, title, text, on: (_s, el) => textStyle(b.ed, el)[key] });
	const none = button(b, { role: "fill-none", title: "無", text: b.ed.t("無"), on: (_s, el) => firstCell(b.ed, el)?.fill == null });
	return [
		fieldRow(b, "字級", size, "pt"),
		fieldRow(b, "行距", numberField(b, "line-spacing", "行距", NUM_FIELDS.lineSpacing, (_s, el) => firstCell(b.ed, el)?.lineSpacing || 1.2), b.ed.t("×字級")),
		row(b, null, bold("bold", "text-bold", "粗體", "B"), bold("italic", "text-italic", "斜體", "I")),
		...colorRow(b, st, "text-color", "文字\u0004color", "文字顏色", (_s, el) => textStyle(b.ed, el).color),
		pair(b, "水平", "text-align", "data-align", [["left", "左"], ["center", "中"], ["right", "右"]], (c, v) => (c?.align || "left") === v),
		pair(b, "垂直", "text-valign", "data-valign", [["top", "上"], ["middle", "中"], ["bottom", "下"]], (c, v) => (c?.valign || "middle") === v),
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

const CHAR_NOTE = "現在改的是格子裡反白的那幾個字（第 {0} 列第 {1} 欄）。字級、粗體、斜體、文字色，還有下面那排「格內文字」，都只套在它們身上；取消反白就回到這一格。";
const CELL_NOTE = "現在改的是正在編輯的這一格（第 {0} 列第 {1} 欄）。在格子裡反白幾個字，字級、粗體、斜體、文字色就只套那幾個字。";

/** The rows that exist only for characters selected in a cell being edited (K21). */
function charRows(b: Builder): HTMLElement[] {
	const on = (key: "sup" | "sub" | "underline" | "strike"): ((s: unknown, el: Editable) => boolean) => (_s, el) => !!probeOf(b.ed, el)?.[key];
	const tog = (role: string, title: string, text: string, key: "sup" | "sub" | "underline" | "strike"): HTMLElement => button(b, { role, title, text, on: on(key) });
	return [
		sub(b, "格內文字（反白處）"),
		row(b, null, tog("text-sup", "上標", "x²", "sup"), tog("text-sub", "下標", "x₂", "sub"), tog("text-underline", "底線", "U", "underline"), tog("text-strike", "刪除線", "S", "strike")),
		row(b, null, button(b, { role: "cell-highlight", title: "黃色高亮", text: b.ed.t("高亮"), on: (_s, el) => probeOf(b.ed, el)?.highlight !== undefined }), button(b, { role: "cell-clear-format", title: "把反白處退回整格的樣式", text: b.ed.t("清除格式") })),
	];
}

/** The rows of the cell tab. */
export function cellsRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	return [
		sub(b, "儲存格樣式"),
		scopeNote(b, "cell-scope", "現在改的是整張表。在表格裡拖曳反白幾格，下面的字級、行距、粗斜體、文字色、對齊、底色與框線就只套那幾格。", "現在改的是反白的 {0} 格（{1}）。點畫布別的地方取消反白，就回到整張表。", [CHAR_NOTE, CELL_NOTE]),
		...styleRows(b, st),
		...(editedAt(b.ed, el) && hasChars(b.ed) ? charRows(b) : []),
		...borderRows(b, st),
		sub(b, "合併"),
		row(b, null, unit(b, b.ed.t("在表格裡拖曳，反白要合併的那幾格，按反白框旁浮出來的「合併儲存格」。反白單一一個已經合併的格子，那顆鈕會變成「取消合併」。搬動整張表請抓最外圈的邊框。"))),
	];
}

/** Changes the cells the style reaches (the highlight, or all) as one undo step and draws again. */
function onCells(ed: EditorInstance, fn: (cell: TableCell) => void): void {
	if (ed.cellEdit) {
		changeCell(ed, (cell) => fn(cell));
		return;
	}
	mutate(ed, (el) => {
		if (isTableEl(el)) for (const c of scopedCells(el, selOf(ed, el))) fn(c);
	});
}

/** Sets a style key on the selected characters while some are selected in the cell being edited, else
 *  on the cells the controls reach (the edited cell, the highlight, or the table). */
function setStyle(ed: EditorInstance, key: "bold" | "italic" | "color" | "sizePt", value: boolean | string | number): void {
	if (ed.cellEdit && formatCellSelection(ed, (r) => void Object.assign(r, { [key]: value }))) return;
	const md = mdOptsOf(ed.deck);
	onCells(ed, (c) => setCellStyle(c, key, value, md));
}

const RUN_TOGGLES: Readonly<Record<string, ToggleKind>> = { "text-underline": "underline", "text-strike": "strike", "text-sup": "sup", "text-sub": "sub" };

/** The buttons that exist only for selected characters. */
function charPressed(ed: EditorInstance, table: TableElement, role: string): boolean {
	const probe = probeOf(ed, table);
	const kind = RUN_TOGGLES[role];
	if (!kind && role !== "cell-highlight" && role !== "cell-clear-format") return false;
	if (!probe) return true;
	if (kind) formatCellSelection(ed, toggleRun(kind, !probe[kind]));
	else if (role === "cell-highlight") formatCellSelection(ed, highlightToggle(probe.highlight === undefined));
	else formatCellSelection(ed, clearFormat);
	return true;
}

const ALIGNS = ["left", "center", "right"];
const VALIGNS = ["top", "middle", "bottom"];

/** What a pressed button of the cell tab does; false for any other button (or when the panel is not a
 *  table's). Bold and italic switch every cell to the opposite of what the first one has. */
export function cellPressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	const table = tableOf(ed);
	if (!table) return false;
	if (charPressed(ed, table, role)) return true;
	if (role === "text-bold" || role === "text-italic") {
		const key = role === "text-bold" ? "bold" : "italic";
		setStyle(ed, key, !textStyle(ed, table)[key]);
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
	if (role === "fill-color") onCells(ed, (c) => void (c.fill = hex ?? null));
	else if (hex) {
		setStyle(ed, "color", hex);
		/* The reference ends the edit when a colour is picked (the palette takes the focus for good);
		   the text boxes keep it (K14). The colour is on the characters before it ends. */
		if (ed.cellEdit) commitCellEdit(ed, true, false);
	}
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
		pen.dash = isInput(node) && node.checked;
		return true;
	}
	if (!tableOf(ed)) return false;
	if (role === "font-size") {
		const v = Number(node.value);
		if (!Number.isFinite(v) || v <= 0 || node.value.trim() === "") restore(ed);
		else setStyle(ed, "sizePt", Math.min(MAX_SIZE_PT, v));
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
