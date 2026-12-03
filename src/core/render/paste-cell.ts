/* One cell of a pasted table, read from the laid-out copy of the source (K23). Everything comes from
 * computed style, so a spreadsheet's class rules, a document's `mso-` leftovers and a web page's inline
 * styles all arrive the same way, and the browser resolves the inheritance from row and table. What is
 * not read on purpose: the font size (every cell gets the one fixed size) and borders (the table gets
 * the default thin line). */
import { PASTE_TABLE_PT } from "../model/paste-table";
import { defCell } from "../model/table";
import type { Run, TableCell } from "../model/types";
import { hex6 } from "../model/util";

type Rec = Record<string, unknown>;
type Win = Window & typeof globalThis;

/** `rrggbb` from a computed colour; null for no colour (a fully clear one counts as none). */
export function rgbToHex6(v: string | null | undefined): string | null {
	const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/i.exec(String(v ?? ""));
	if (!m) return hex6(v);
	if (m[4] !== undefined && +m[4] < 0.05) return null;
	return [m[1], m[2], m[3]].map((n) => Math.round(+(n ?? 0)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

const horizontal = (v: string): "left" | "center" | "right" => (/right|end/.test(v) ? "right" : /center/.test(v) ? "center" : "left");

/** A document writes a cell's alignment on the paragraph inside it (`<p align=center>`), not on the
 *  cell. The first element in the cell that holds text gives the alignment when the cell has none. */
function paragraphAlign(win: Win, td: Element): "left" | "center" | "right" {
	for (const child of Array.from(td.children)) {
		if (!(child.textContent ?? "").trim()) continue;
		return horizontal(win.getComputedStyle(child).textAlign || child.getAttribute("align")?.toLowerCase() || "");
	}
	return "left";
}

/** The runs of a cell: the text, with what differs from `base` written on the runs that differ. */
function cellRuns(win: Win, td: Element, base: Rec): Rec[] {
	const runs: Rec[] = [];
	const push = (text: string, st: Rec): void => {
		if (text) runs.push({ ...st, text });
	};
	/* Recursive, but the copy it walks was cut at 256 levels (sanitizeHtml), so the stack stays small. */
	const visit = (parent: Element, st: Rec): void => {
		for (const n of Array.from(parent.childNodes)) {
			if (n.nodeType === 3) {
				push((n.textContent ?? "").replace(/\s+/g, " "), st);
				continue;
			}
			if (n.nodeType !== 1) continue;
			const e = n as Element;
			const last = runs[runs.length - 1];
			if (e.localName === "br") {
				if (last) last.text = `${String(last.text)}\n`;
				else push("\n", st);
				continue;
			}
			const cs = win.getComputedStyle(e);
			if (/^(block|list-item|flow-root|table-caption)$/.test(cs.display) && last && !/\n$/.test(String(last.text))) last.text = `${String(last.text)}\n`;
			visit(e, runStyle(cs, st));
		}
	};
	visit(td, base);
	if (runs.length) {
		const first = runs[0] as Rec;
		const tail = runs[runs.length - 1] as Rec;
		first.text = String(first.text).replace(/^[ \n]+/, "");
		tail.text = String(tail.text).replace(/[ \n]+$/, "");
	}
	return runs.filter((r) => r.text);
}

/** `st` with what an element's computed style adds: bold, italic, underline, strike, super- and
 *  subscript, colour (plain black counts as none) and a highlight (a background that is not clear).
 *  Super- and subscript are read from the vertical alignment only: a smaller size beside it is
 *  dropped, the export shrinks them itself and a second shrink would make a subscript vanish. */
function runStyle(cs: CSSStyleDeclaration, st: Rec): Rec {
	const s: Rec = { ...st };
	if (+cs.fontWeight >= 600) s.bold = true;
	if (cs.fontStyle === "italic" || cs.fontStyle === "oblique") s.italic = true;
	if (/underline/.test(cs.textDecorationLine)) s.underline = true;
	if (/line-through/.test(cs.textDecorationLine)) s.strike = true;
	if (cs.verticalAlign === "super") s.sup = true;
	else if (cs.verticalAlign === "sub") s.sub = true;
	const color = rgbToHex6(cs.color);
	if (color && color !== "000000") s.color = color;
	const highlight = rgbToHex6(cs.backgroundColor);
	if (highlight) s.highlight = highlight;
	return s;
}

/** The table cell for a laid-out `td` or `th`. */
export function cellFromTd(win: Win, td: Element): TableCell {
	const cs = win.getComputedStyle(td);
	const cell = defCell();
	cell.sizePt = PASTE_TABLE_PT;
	const bg = rgbToHex6(cs.backgroundColor);
	/* A spreadsheet writes a white background on every cell, and "no background" and "white" cannot be told
	   apart, so both are white: the text is dark, and dark on clear is unreadable on a dark slide. */
	cell.fill = bg && bg !== "FFFFFF" ? bg : "FFFFFF";
	const own = horizontal(cs.textAlign || td.getAttribute("align")?.toLowerCase() || "");
	cell.align = own === "left" ? paragraphAlign(win, td) : own;
	const v = cs.verticalAlign || td.getAttribute("valign")?.toLowerCase() || "";
	cell.valign = /top/.test(v) ? "top" : /bottom/.test(v) ? "bottom" : "middle";
	cell.bold = +cs.fontWeight >= 600;
	cell.italic = cs.fontStyle === "italic" || cs.fontStyle === "oblique";
	const color = rgbToHex6(cs.color);
	if (color && color !== "000000") cell.color = color;
	const base: Rec = { bold: cell.bold, italic: cell.italic, color: cell.color, sizePt: cell.sizePt };
	if (/underline/.test(cs.textDecorationLine)) base.underline = true;
	if (/line-through/.test(cs.textDecorationLine)) base.strike = true;
	const runs = cellRuns(win, td, base);
	cell.text = runs.map((r) => String(r.text)).join("");
	if (runs.length) cell.runs = runs as unknown as Run[];
	return cell;
}
