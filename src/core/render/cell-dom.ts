/* The in-place editor of a table cell works on one block inside the cell's td: a span per run (keyed
 * `data-r` by the run's index when the block was drawn), and a placeholder <br data-mk> when the text
 * is empty or ends with a line break (a last empty line shows only when something follows the break).
 * The DOM is the truth while editing: after every input it is read back into runs, each text taking
 * the style of the span it is in, found through the key, so it survives the browser moving text
 * between spans. A cell is a single paragraph, so a position is a character offset in the whole
 * cell, and a line break is a "\n" character (the browser's own <br> counts as one too, except what
 * the browser puts last as its placeholder for a final empty line). */
import { pt2px } from "../model/constants";
import type { CharSel } from "../model/cell-text";
import type { Run } from "../model/types";
import { styleRun } from "./text";

const TEXT = 3;
const ELEMENT = 1;

const asEl = (n: Node | null): HTMLElement | null => (n && n.nodeType === ELEMENT ? (n as HTMLElement) : null);
const isMark = (n: Node): boolean => asEl(n)?.dataset.mk !== undefined;
const runText = (r: Run): string => String(r.text || "");

/** Makes the placeholder right: at the end of the block when the text is empty or ends with a line
 *  break (a last empty line shows only when something follows the break), and nowhere else. */
export function settleMark(doc: Document, root: HTMLElement): void {
	for (const m of Array.from(root.querySelectorAll("br[data-mk]"))) m.remove();
	const pieces = piecesOf(root);
	if (pieces[pieces.length - 1]?.node.nodeName === "BR") pieces.pop();
	const last = pieces[pieces.length - 1];
	if (!last || last.text.endsWith("\n")) {
		const br = doc.createElement("br");
		br.dataset.mk = "1";
		root.appendChild(br);
	}
}

/** Draws the runs into `root`: the spans, and the placeholder where one is needed. */
export function fillCellEdit(doc: Document, root: HTMLElement, runs: readonly Run[]): void {
	root.replaceChildren();
	runs.forEach((r, i) => {
		const sp = doc.createElement("span");
		sp.dataset.r = String(i);
		sp.textContent = runText(r);
		styleRun(sp, r, 12);
		root.appendChild(sp);
	});
	settleMark(doc, root);
}

/** Gives the block the size and colour of the first run. Text the browser puts outside every span
 *  (everything deleted, then typed) lands in the block itself, and without this it would show in the
 *  page's default size until it is read back and drawn again (K43 was the same trap in text boxes).
 *  Only size and colour: a span always sets both itself, but bold, underline, spacing and the like
 *  would spread to every span that does not say otherwise. */
export function styleCellRoot(root: HTMLElement, first: Run): void {
	root.style.fontSize = `${pt2px(first.sizePt || 12)}px`;
	root.style.color = `#${first.color || "1A1A1A"}`;
}

interface Atom {
	node: Node;
	text: string;
}

/** What is in the block in order: each text node outside the marks and each <br>. */
function piecesOf(root: HTMLElement): Atom[] {
	const out: Atom[] = [];
	const walk = (n: Node): void => {
		for (const c of Array.from(n.childNodes)) {
			if (c.nodeType === TEXT) {
				if ((c as Text).data) out.push({ node: c, text: (c as Text).data });
			} else if (c.nodeType === ELEMENT && !isMark(c)) {
				if (c.nodeName === "BR") out.push({ node: c, text: "\n" });
				else walk(c);
			}
		}
	};
	walk(root);
	return out;
}

/** The characters of the block in order. A line break with nothing behind it, not even a mark, draws no line:
 *  it is what Chrome itself puts at the end, a <br> or a second "\n", to show the empty line after a break. */
function atomsOf(root: HTMLElement): Atom[] {
	const out = piecesOf(root);
	const last = out[out.length - 1];
	if (!last?.text.endsWith("\n") || (last.node.nodeType === TEXT && root.querySelector("br[data-mk]"))) return out;
	last.text = last.text.slice(0, -1);
	if (!last.text) out.pop();
	return out;
}

/** (node, offset) -> character offset in the cell, or null outside the block. */
export function cellOffset(root: HTMLElement, node: Node, offset: number): number | null {
	if (!root.contains(node)) return null;
	const counted = new Map(atomsOf(root).map((a) => [a.node, a.text.length]));
	let o = 0;
	let hit = false;
	const walk = (n: Node): void => {
		if (hit) return;
		if (n === node) {
			if (n.nodeType === TEXT) o += Math.min(offset, counted.get(n) ?? 0);
			else Array.from(n.childNodes).slice(0, offset).forEach(walk);
			hit = true;
			return;
		}
		if (n.nodeType === TEXT) o += counted.get(n) ?? 0;
		else if (n.nodeType === ELEMENT && !isMark(n)) {
			if (n.nodeName === "BR") o += counted.get(n) ?? 0;
			else for (const c of Array.from(n.childNodes)) walk(c);
		}
	};
	walk(root);
	return hit ? o : null;
}

/** Character offset -> (node, offset). Where two texts meet this is the end of the left one, where
 *  typed text continues that text's style. In a cell without text it is inside the empty span. */
export function cellPoint(root: HTMLElement, o: number): { node: Node; offset: number } {
	const atoms = atomsOf(root);
	let acc = 0;
	for (const a of atoms) {
		if (a.node.nodeType === TEXT) {
			if (o <= acc + a.text.length) return { node: a.node, offset: Math.max(0, o - acc) };
		} else if (o <= acc) {
			const parent = a.node.parentNode ?? root;
			return { node: parent, offset: Array.from(parent.childNodes).indexOf(a.node as ChildNode) };
		}
		acc += a.text.length;
	}
	const last = atoms[atoms.length - 1];
	if (last?.node.nodeType === TEXT) return { node: last.node, offset: last.text.length };
	if (last) {
		const parent = last.node.parentNode ?? root;
		return { node: parent, offset: Array.from(parent.childNodes).indexOf(last.node as ChildNode) + 1 };
	}
	return { node: root.querySelector("[data-r]") ?? root, offset: 0 };
}

export interface RangeLike {
	startContainer: Node;
	startOffset: number;
	endContainer: Node;
	endOffset: number;
}

/** The selected characters of a DOM range inside the block, or null when it reaches outside. */
export function cellSelOf(root: HTMLElement, r: RangeLike): CharSel | null {
	const a = cellOffset(root, r.startContainer, r.startOffset);
	const b = cellOffset(root, r.endContainer, r.endOffset);
	return a === null || b === null ? null : { o0: Math.min(a, b), o1: Math.max(a, b) };
}

/** The block -> runs, each with its full style. `src` is the cell's resolved runs when the block was
 *  drawn: a span's key points into it. Text outside every span takes the style of the text on its
 *  left, or of the first run at the start. */
export function runsFromCell(root: HTMLElement, src: readonly Run[]): Run[] {
	const out: Run[] = [];
	let last: Run | null = null;
	const styleOf = (n: Node): Run => {
		for (let a = asEl(n.parentNode); a && a !== root; a = asEl(a.parentNode)) {
			const r = a.dataset.r === undefined ? undefined : src[Number(a.dataset.r)];
			if (r) return r;
		}
		return last ?? src[0] ?? { text: "" };
	};
	for (const a of atomsOf(root)) {
		const style = styleOf(a.node);
		last = style;
		out.push({ ...style, text: a.text });
	}
	return out;
}
