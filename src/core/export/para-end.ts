/* The text size at the end of an empty paragraph (X16): the size of what is typed there in PowerPoint. The export
 * library keeps one for the whole box or cell, the first it meets, and writes it on every paragraph; the line height
 * is a fixed value of its own, so this never showed. Where the last line has text, typing goes on in the size of that
 * text whatever the end says, so those paragraphs stay as the library writes them. */
import type { DeckElement, TableElement } from "../model/types";
import { isTextPath } from "./elements";
import { parasToPptx, cellRunsPptx, type PText } from "./runs";
import { cellHasRuns, mergeDeadRows } from "./table";

/** For each paragraph the size its empty last line has, or null when that line has text. From the runs as they were
 *  given to the library: a soft break starts a line, breakLine ends the paragraph. */
function endSizes(runs: readonly PText[]): (number | null)[] {
	const sizes: (number | null)[] = [];
	let written = false;
	runs.forEach((r, i) => {
		written = !!r.text || (written && !r.options.softBreakBefore);
		if (!r.options.breakLine && i < runs.length - 1) return;
		sizes.push(written ? null : Number(r.options.fontSize));
		written = false;
	});
	return sizes;
}

/* Another number of paragraphs than expected would give sizes to the wrong ones: then all stay as they are. */
function setEnds(body: string, sizes: readonly (number | null)[]): string {
	if ((body.match(/<a:p>/g) ?? []).length !== sizes.length) return body;
	let i = 0;
	return body.replace(/<a:p>[\s\S]*?<\/a:p>/g, (p) => {
		const sz = Math.round((sizes[i++] ?? 0) * 100);
		return sz > 0 ? p.replace(/(<a:endParaRPr\b[^>]*? sz=")\d+/, `$1${sz}`) : p;
	});
}

/** The written cells are those not covered by a merge, in rows that are not covered as a whole. */
function setCellEnds(frame: string, el: TableElement): string {
	const { dead } = mergeDeadRows(el.cells, el.rowH);
	const cells = el.cells.filter((_r, ri) => !dead[ri]).flatMap((row) => row.filter((c) => !c.covered));
	let i = 0;
	return frame.replace(/<a:tc\b([^>]*)>[\s\S]*?<\/a:tc>/g, (tc, attrs: string) => {
		if (/\b[hv]Merge=/.test(attrs)) return tc;
		const cell = cells[i++];
		return cell && cellHasRuns(cell) ? setEnds(tc, endSizes(cellRunsPptx(cell))) : tc;
	});
}

/** The slide with the empty paragraphs of its text boxes, shapes and tables ending in their own size. */
export function patchParaEnds(s: string, els: readonly DeckElement[]): string {
	const boxes = new Map(els.filter((el) => el.type === "table" || (isTextPath(el) && "paras" in el && el.paras)).map((el) => [el.id, el]));
	if (!boxes.size) return s;
	return s.replace(/<p:(sp|graphicFrame)>[\s\S]*?<\/p:\1>/g, (shape) => {
		const el = boxes.get(/<p:cNvPr id="\d+" name="([^"]*)"/.exec(shape)?.[1] ?? "");
		if (!el) return shape;
		return el.type === "table" ? setCellEnds(shape, el) : setEnds(shape, endSizes(parasToPptx(el)));
	});
}
