/* What a person does in the table of the chart window's data page (C03): typing, the keys, rows and columns, and
 * pasting a copied range. Each is one undo step and is drawn on the slide at once.
 *
 * What is typed in a cell is written when the cell is left; typed-field.ts sees to it that saving, undo or a press
 * elsewhere does not lose it. */
import { fitBubbleRoom } from "../core/export/chart-bubble-room";
import { addCol, addRow, cellText, CHART_PASTE_MAX_ROWS, dropCol, dropRow, pasteGrid, setCell } from "../core/model/chart-table-edit";
import { tableFor, type ChartTable } from "../core/model/chart-table";
import { PASTE_TABLE_MAX_CHARS } from "../core/model/paste-table";
import { isGrid, readGrid } from "../core/model/text-grid";
import { drawData, goTo, syncTools } from "./chart-data";
import { chartTarget, optionOf, type CellAt, type ChartUi } from "./chart-state";
import type { EditorInstance } from "./instance";
import { isInput } from "./realm";
import { enteringTyped, leaveTyped } from "./typed-field";

/** An Enter this soon after an input method has finished only confirms its choice (as in cell-edit.ts). */
const COMPOSE_ENTER_MS = 60;
/** How much of a refused text a notice repeats. */
const QUOTE_CHARS = 40;

const isCell = (n: unknown): n is HTMLInputElement => isInput(n) && n.dataset.role === "chart-cell";
const placeOf = (n: HTMLInputElement): CellAt => ({ r: Number(n.dataset.r), c: Number(n.dataset.c) });

/** The table of the option as it is now, not as it was drawn: an undo or a change elsewhere may have come between. */
function tableNow(ed: EditorInstance, ui: ChartUi): ChartTable | null {
	const el = chartTarget(ed, ui);
	const found = el && tableFor(optionOf(el), ui.data.apart === el.id);
	return found && "table" in found ? found.table : null;
}

/** Runs `change` on the table as one undo step; none when it returns false. */
function edit(ed: EditorInstance, ui: ChartUi, change: (t: ChartTable) => boolean): boolean {
	const before = ed.snapshot();
	const t = tableNow(ed, ui);
	if (!t || !change(t)) return false;
	const el = chartTarget(ed, ui);
	if (el) fitBubbleRoom(optionOf(el), el);
	ed.commitUndo(before);
	void ed.render();
	return true;
}

/** A cell was left, or is being saved, with `node.value` in it (`node` may be a copy of the box). */
export function cellChanged(ed: EditorInstance, ui: ChartUi, node: HTMLInputElement): void {
	const { r, c } = placeOf(node);
	/* The box shows the typing now and not what the page was drawn from: the next look at the deck draws it again,
	   also when an undo has brought the same data back by then. */
	ui.key = "";
	edit(ed, ui, (t) => {
		const done = setCell(t, r, c, node.value);
		if (done !== "bad") return done === "ok";
		const typed = node.value.trim().slice(0, QUOTE_CHARS);
		node.value = cellText(t, r, c);
		/* Half a number at the moment the deck is saved: the person is still typing it. */
		if (!enteringTyped(ed)) ed.services.notify?.(ed.t("「{0}」不是數字，沒有寫入", typed));
		return false;
	});
}

/** Where the key goes from a cell; null when it is not one that moves. */
function keyTarget(t: ChartTable, box: HTMLInputElement, e: KeyboardEvent): CellAt | null {
	const { r, c } = placeOf(box);
	const width = t.cols + 1;
	switch (e.key) {
		case "Enter":
			return { r: r + (e.shiftKey ? -1 : 1), c };
		case "Tab": {
			const n = r * width + c + (e.shiftKey ? -1 : 1);
			return { r: Math.floor(n / width), c: ((n % width) + width) % width };
		}
	}
	if (e.shiftKey) return null;
	const [from, to, end] = [box.selectionStart ?? 0, box.selectionEnd ?? 0, box.value.length];
	const all = from === 0 && to === end;
	switch (e.key) {
		case "ArrowUp":
			return { r: r - 1, c };
		case "ArrowDown":
			return { r: r + 1, c };
		case "ArrowLeft":
			return all || (from === 0 && to === 0) ? { r, c: c - 1 } : null;
		case "ArrowRight":
			return all || (from === end && to === end) ? { r, c: c + 1 } : null;
	}
	return null;
}

function keyPressed(ed: EditorInstance, ui: ChartUi, box: HTMLInputElement, e: KeyboardEvent): void {
	const t = ui.data.port;
	if (!t || e.metaKey || e.ctrlKey || e.altKey) return;
	const to = keyTarget(t, box, e);
	if (!to) return;
	const there = to.r >= 0 && to.c >= 0 && to.r <= t.rows && to.c <= t.cols;
	/* At either end of the table Tab goes on to what comes next in the window. */
	if (!there && e.key === "Tab") return;
	e.preventDefault();
	leaveTyped(ed);
	drawData(ed, ui);
	goTo(ed, ui.data, there ? to : placeOf(box));
}

/** Gives each series of a scatter chart its own column of X values, or back one for all; the chart stays as it is. */
function setApart(ed: EditorInstance, ui: ChartUi): void {
	const { data } = ui;
	leaveTyped(ed);
	data.apart = data.port?.kind === "xy" ? (chartTarget(ed, ui)?.id ?? null) : null;
	data.at = null;
	drawData(ed, ui);
}

const seriesName = (ed: EditorInstance) => (n: number): string => ed.t("數列 {0}", n);

/** A button above the table was pressed; false when the role is none of theirs. */
export function toolPressed(ed: EditorInstance, ui: ChartUi, role: string): boolean {
	if (role === "chart-x-apart") {
		setApart(ed, ui);
		return true;
	}
	if (!/^chart-(row|col)-(add|del)$/.test(role)) return false;
	leaveTyped(ed);
	let to: CellAt = ui.data.at ?? { r: 0, c: 0 };
	const { r, c } = to;
	const done = edit(ed, ui, (t) => {
		if (role === "chart-row-add") {
			/* With a name on top selected, or nothing, there is no row to go below. */
			to = { r: (r || t.rows) + 1, c: 0 };
			addRow(t, to.r - 1);
			return true;
		}
		if (role === "chart-col-add") {
			/* A new series of a scatter or bubble chart can be two or three columns, X, Y and size: it goes behind all of the one
			   that is selected, and its name stands above the second. */
			const last = !c ? t.cols : t.stride ? (Math.floor(c / t.stride) + 1) * t.stride - 1 : c;
			if (!addCol(t, last, seriesName(ed))) return false;
			to = { r: 0, c: last + 1 + Number(!!t.isX?.(last)) };
			return true;
		}
		const gone = role === "chart-row-del" ? dropRow(t, r) : dropCol(t, c);
		to = { r: Math.min(r, t.rows), c: Math.min(c, t.cols) };
		return gone;
	});
	if (!done) return true;
	drawData(ed, ui);
	goTo(ed, ui.data, to);
	return true;
}

/** Puts a copied range in from the cell on. One value alone goes into the box like any text. */
function pasted(ed: EditorInstance, ui: ChartUi, box: HTMLInputElement, e: ClipboardEvent): void {
	const text = e.clipboardData?.getData("text/plain") ?? "";
	if (e.defaultPrevented || !isGrid(text)) return;
	e.preventDefault();
	leaveTyped(ed);
	const { r, c } = placeOf(box);
	const say = (message: string, ...args: number[]): void => ed.services.notify?.(ed.t(message, ...args));
	edit(ed, ui, (t) => {
		const grid = text.length > PASTE_TABLE_MAX_CHARS ? null : readGrid(text, t.rows + CHART_PASTE_MAX_ROWS + 1);
		const done = grid && pasteGrid(t, r, c, grid, seriesName(ed));
		if (!done) {
			say("貼上的表格太大，沒有貼上");
			return false;
		}
		if (done.bad) say("有 {0} 格不是數字，已留空", done.bad);
		if (done.cut) say("這種圖只有一欄數值，多出的 {0} 欄沒有貼上", done.cut);
		return done.changed;
	});
	drawData(ed, ui);
	goTo(ed, ui.data, { r, c });
}

/** Escape in a cell writes what was typed and leaves the cell; the window stays (the next Escape closes it). */
export function leaveCell(ed: EditorInstance, ui: ChartUi): boolean {
	if (ui.tab !== "data" || !isCell(ed.viewDoc.activeElement)) return false;
	leaveTyped(ed);
	drawData(ed, ui);
	ui.tabs.data.focus({ preventScroll: true });
	return true;
}

export function attachData(ed: EditorInstance, ui: ChartUi): void {
	const { grid } = ui.data;
	let composed = 0;
	ed.listen(grid, "focusin", (e) => {
		if (!isCell(e.target)) return;
		ui.data.at = placeOf(e.target);
		syncTools(ed, ui.data);
	});
	ed.listen(grid, "compositionend", () => void (composed = Date.now()));
	ed.listen(grid, "keydown", (e) => {
		if (!isCell(e.target) || e.isComposing || e.key === "Process") return;
		if (e.key === "Enter" && Date.now() - composed < COMPOSE_ENTER_MS) return;
		keyPressed(ed, ui, e.target, e);
	});
	/* The first press picks the cell, and what is typed takes the place of its text; a second one sets the caret. */
	ed.listen(grid, "mousedown", (e) => {
		if (e.button !== 0 || !isCell(e.target) || ed.viewDoc.activeElement === e.target) return;
		e.preventDefault();
		goTo(ed, ui.data, placeOf(e.target));
	});
	ed.listen(grid, "paste", (e) => {
		if (isCell(e.target)) pasted(ed, ui, e.target, e);
	});
}
