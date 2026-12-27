/* Copy, cut and paste of the selected cells of a table (K72). With cells selected, copying takes those cells,
 * as a table of their own in the clipboard, so that a paste where no cell is selected still has something to
 * add. A paste while a cell is selected puts one pasted table into the cells from there on; the rules for that
 * are in core table-paste.ts. */
import { clearCells, cutOut, pasteCells } from "../core/model/table-paste";
import { stripUnsafeLinks } from "../core/model/link-safety";
import { countElementLinks } from "../core/model/link-scan";
import { normalizeCellSel, type CellSel } from "../core/model/table-cells";
import { isTableEl } from "../core/model/table-structure";
import type { ImageElement, PageElement, TableElement } from "../core/model/types";
import { randomId } from "../core/model/util";
import { normalizeForView } from "../core/render";
import type { EditorInstance } from "./instance";
import { keepCellSel } from "./table-insert";

/** The table whose cells are selected, and which ones. */
function selectedCells(ed: EditorInstance): { el: TableElement; sel: CellSel } | null {
	const sel = ed.cellSel;
	const el = sel ? ed.elements().find((e) => e.id === sel.id) : undefined;
	return sel && el && isTableEl(el) && !el.locked ? { el, sel } : null;
}

/** What copying takes while cells are selected; null when none are. */
export function copiedCells(ed: EditorInstance): PageElement[] | null {
	const cur = selectedCells(ed);
	return cur && [cutOut(cur.el, cur.sel)];
}

/** The rest of a cut, after the copy: the selected cells lose their text, as one undo step. False when none are selected. */
export function emptyCells(ed: EditorInstance): boolean {
	const cur = selectedCells(ed);
	if (!cur) return false;
	ed.commitUndo();
	clearCells(cur.el, cur.sel);
	void ed.render();
	return true;
}

/** Where a paste goes: the first selected cell. Taken when the paste comes, as measuring what is pasted can take a while. */
export type PasteTarget = Pick<CellSel, "id" | "r0" | "c0">;

export function pasteTarget(ed: EditorInstance): PasteTarget | null {
	const sel = selectedCells(ed)?.sel;
	return sel ? { id: sel.id, r0: sel.r0, c0: sel.c0 } : null;
}

const sum = (a: readonly number[], n: number): number => a.slice(0, n).reduce((x, y) => x + y, 0);

/** The column (or row) of a table that position `at`, from its edge, falls in. */
function indexAt(sizes: readonly number[], at: number): number {
	const i = sizes.findIndex((_s, k) => at < sum(sizes, k + 1));
	return i < 0 ? sizes.length - 1 : i;
}

/** Moves the pictures that lay over the cells of `src` to the same cells of `el`, where `src` starts at (r0, c0):
 *  in the middle of the column, smaller when it is narrower, and as far down in the row as they were. */
function placePictures(el: TableElement, src: TableElement, at: PasteTarget, pictures: readonly ImageElement[]): void {
	for (const p of pictures) {
		const c = indexAt(src.colW, p.x + p.w / 2 - src.x);
		const r = indexAt(src.rowH, p.y - src.y);
		const width = el.colW[at.c0 + c] ?? p.w;
		const down = p.y - src.y - sum(src.rowH, r);
		const k = Math.min(1, width / p.w);
		p.w = Math.max(1, Math.round(p.w * k));
		p.h = Math.max(1, Math.round(p.h * k));
		p.x = Math.round(el.x + sum(el.colW, at.c0 + c) + (width - p.w) / 2);
		p.y = Math.round(el.y + sum(el.rowH, at.r0 + r) + down);
	}
}

/** Pastes `els` into the cells from `target` on, as one undo step. False when that is not what they are for: they
 *  are not one table, or the table of the target is not there any more. Then they are the page's. Only a table
 *  from outside may bring pictures, those that were in its cells. */
export function pasteIntoCells(ed: EditorInstance, target: PasteTarget | null, els: readonly PageElement[], outside: boolean): boolean {
	const el = target ? ed.elements().find((e) => e.id === target.id) : undefined;
	if (!target || !el || !isTableEl(el) || !el.cells[target.r0]?.[target.c0]) return false;
	if (els[0]?.type !== "table" || (els.length > 1 && !outside)) return false;
	if (ed.cellSel) keepCellSel(ed.cellSel);
	const before = ed.snapshot();
	try {
		/* On a page of its own, so that what is pasted is checked before it touches the table. */
		const page = { id: "p", elements: els.map((e) => ({ ...e, id: randomId("e") })) };
		const [src, ...rest] = normalizeForView({ ...ed.deck, master: undefined, pages: [page] }, ed.win, { lang: ed.envLang, defaults: ed.defaults }).deck.pages[0]?.elements ?? [];
		if (!src || !isTableEl(src)) return false;
		stripUnsafeLinks([src]);
		const range = pasteCells(el, target.r0, target.c0, src);
		if (!range) {
			ed.services.notify?.(ed.t("貼上的表格太大，沒有貼上"));
			return true;
		}
		const pictures = rest.filter((e): e is ImageElement => e.type === "image");
		if (pictures.length) {
			placePictures(el, src, target, pictures);
			el.groupId ??= randomId("g");
			for (const p of pictures) p.groupId = el.groupId;
			ed.elements().push(...pictures);
		}
		ed.commitUndo(before);
		finish(ed, el, normalizeCellSel(el, range.r0, range.c0, range.r1, range.c1));
		const risky = countElementLinks([src]);
		if (risky) ed.services.notify?.(ed.t("貼上的內容帶有指向別台電腦的檔案或使用特殊協定的連結：{0} 個，已照原樣保留。", risky));
	} catch (err) {
		ed.deck = before.deck;
		ed.services.notify?.(ed.t("貼上的元素格式不完整：{0}", err instanceof Error ? err.message : String(err)));
	}
	return true;
}

/** Selects the cells that were pasted, unless something has begun to be edited while they were measured. */
function finish(ed: EditorInstance, el: TableElement, sel: CellSel): void {
	const ce = ed.cellEdit;
	if (ed.editing === null) {
		ed.setSelection([el.id]);
		ed.cellSel = keepCellSel(sel);
	} else if (ce) {
		/* What is typed next is a step after the paste, not one with it. */
		ce.snap = ed.snapshot();
		ce.pushed = false;
	}
	void ed.render();
}
