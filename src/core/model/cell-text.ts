/* The text of one table cell as the cell editor changes it (K21), free of the DOM. A cell is a single
 * paragraph: a line break is a "\n" inside the text, and a position is a character offset in the
 * whole cell. The editor reads the characters back from the DOM after every input; the changes here
 * are the ones it makes on the model itself (a format on the selected characters). Runs are changed in place on resolved copies (table.ts cellRuns) and normCell() slims
 * them again, so a cell whose runs add nothing goes back to the flat form. */
import { runsSplitAt } from "./runs";
import { cellRuns, normCell } from "./table";
import type { MarkdownOptions, Run, TableCell } from "./types";
import type { Rec } from "./util";

/** The characters from `o0` up to (not including) `o1`; a caret has `o0 === o1`. */
export interface CharSel {
	o0: number;
	o1: number;
}

const runText = (r: Run): string => String(r.text || "");

/** The run the panel shows for the selection: the one its first character is in, or null for a caret
 *  or no selection (then the panel shows the cell). */
export function probeRun(cell: object, sel: CharSel | null): Run | null {
	if (!sel || sel.o1 <= sel.o0) return null;
	const runs = cellRuns(cell);
	let acc = 0;
	for (const r of runs) {
		const n = runText(r).length;
		if (sel.o0 < acc + n) return r;
		acc += n;
	}
	return runs[runs.length - 1] ?? null;
}

/** Sets the runs of a cell the editor has read back; no runs at all means no text. */
export function setCellRuns(cell: TableCell, runs: Run[], md: MarkdownOptions): void {
	if (!runs.length) {
		delete cell.runs;
		cell.text = "";
		return;
	}
	cell.runs = runs;
	normCell(cell as unknown as Rec, md);
}

/** Changes the style of the selected characters only: the runs are cut at the two ends of the
 *  selection and `fn` is applied to the pieces inside. A selection past the end is cut to the text. */
export function patchCellRuns(cell: TableCell, sel: CharSel, md: MarkdownOptions, fn: (run: Run) => void): void {
	if (sel.o1 <= sel.o0) return;
	const rs = cellRuns(cell);
	const i0 = runsSplitAt(rs, sel.o0);
	const i1 = runsSplitAt(rs, sel.o1);
	for (let i = i0; i < i1; i++) fn(rs[i] as Run);
	setCellRuns(cell, rs, md);
}

/** Highlight on (yellow) or off. */
export const highlightToggle =
	(on: boolean) =>
	(run: Run): void => {
		if (on) run.highlight = "FFFF00";
		else delete run.highlight;
	};

const CLEARED = ["sup", "sub", "underline", "strike", "highlight", "charSpacing", "fontFace", "outline", "glow", "bold", "italic", "color", "sizePt"] as const;

/** Clear format: everything a run can set is taken off, so the characters look like the cell. */
export function clearFormat(run: Run): void {
	for (const k of CLEARED) delete run[k];
}
