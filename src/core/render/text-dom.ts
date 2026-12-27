/* The in-place text editor works on the text block txtBlock() draws: one [data-p] div per
 * paragraph, one [data-r="paragraph:run"] span per run, bullets and empty-paragraph placeholders
 * marked [data-mk]. While editing, the DOM is the truth and is read back into paragraphs after
 * every input; a run's style comes from the paragraphs as they were when editing began, found
 * through the span's key, so it survives the browser moving spans between paragraphs. Redrawing on
 * every key would lose the caret and break input method composition. */
import { PARA_OPT_KEYS, paraLen, runStyle } from "../model/text";
import { mergeRuns, type TextPos, type TextSel } from "../model/runs";
import type { Paragraph, Run, RunStyle } from "../model/types";
import { cloneJson } from "../model/util";
import { styleRun } from "./text";

const TEXT = 3;
const ELEMENT = 1;

const asEl = (n: Node | null): HTMLElement | null => (n && n.nodeType === ELEMENT ? (n as HTMLElement) : null);
const isMark = (n: Node): boolean => asEl(n)?.dataset.mk !== undefined;

/** The paragraph divs in the order they stand in now. A position counts these: the key in `data-p` is the place the
 *  paragraph had when the block was drawn, and stays the same when the browser removes one in front of it. */
const paraDivs = (root: HTMLElement): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>("[data-p]"));

/** Puts what stands in the block itself into paragraph divs (K76). Chrome removes the last paragraph div on Backspace
 *  in an empty one, and then types into the block; without a paragraph around the caret it has no position, and
 *  Return and a paste found no place to go in. Pieces side by side become one paragraph, in the look of the one in
 *  front of them or of the first in `src`; a block with nothing in it gets an empty one. Returns whether
 *  anything changed: moving nodes takes the selection off them, and the caller puts it back. */
export function settleParas(root: HTMLElement, src: readonly Paragraph[]): boolean {
	const doc = root.ownerDocument;
	let key = "0";
	let open: HTMLElement | null = null;
	let changed = false;
	const newDiv = (): HTMLElement => {
		const div = doc.createElement("div");
		div.dataset.p = key;
		div.style.textAlign = src[Number(key)]?.align || "left";
		return div;
	};
	for (const node of Array.from(root.childNodes)) {
		const el = asEl(node);
		if (el?.dataset.p !== undefined) {
			key = el.dataset.p;
			open = null;
			continue;
		}
		changed = true;
		if (!node.textContent) {
			if (el?.tagName === "BR") open = null;
			node.remove();
		} else if (el?.tagName === "DIV") {
			el.dataset.p = key;
			open = null;
		} else {
			open ??= root.insertBefore(newDiv(), node);
			open.appendChild(node);
		}
	}
	if (root.firstChild) return changed;
	const br = doc.createElement("br");
	br.dataset.mk = "1";
	root.appendChild(newDiv()).appendChild(br);
	return true;
}

/** (node, offset) -> character position in its paragraph, or null outside the paragraphs. */
export function editPos(root: HTMLElement, node: Node, offset: number): TextPos | null {
	const base = node.nodeType === TEXT ? node.parentNode : node;
	const pdiv = asEl(base)?.closest<HTMLElement>("[data-p]");
	if (!pdiv || !root.contains(pdiv)) return null;
	let o = 0;
	let hit = false;
	const walk = (n: Node): void => {
		if (hit) return;
		if (n === node && n.nodeType === ELEMENT) {
			for (let i = 0; i < offset && i < n.childNodes.length; i++) walk(n.childNodes[i] as Node);
			hit = true;
			return;
		}
		if (n.nodeType === TEXT) {
			if (n === node) {
				o += offset;
				hit = true;
			} else o += (n as Text).data.length;
			return;
		}
		if (n.nodeType !== ELEMENT || isMark(n)) return;
		for (const c of Array.from(n.childNodes)) {
			walk(c);
			if (hit) return;
		}
	};
	walk(pdiv);
	return { p: paraDivs(root).indexOf(pdiv), o };
}

function textNodes(n: Node, out: Text[]): Text[] {
	for (const c of Array.from(n.childNodes)) {
		if (c.nodeType === TEXT) out.push(c as Text);
		else if (c.nodeType === ELEMENT && !isMark(c)) textNodes(c, out);
	}
	return out;
}

/** Character position -> (node, offset). At a run boundary this is the end of the left run, where
 *  typed text continues that run's style. An empty paragraph gives the point after its placeholder. */
export function editNode(root: HTMLElement, p: number, o: number): { node: Node; offset: number } | null {
	const pdiv = paraDivs(root)[p];
	if (!pdiv) return null;
	let acc = 0;
	for (const t of textNodes(pdiv, [])) {
		if (o <= acc + t.data.length) return { node: t, offset: o - acc };
		acc += t.data.length;
	}
	return { node: pdiv, offset: pdiv.childNodes.length };
}

/** Where to put the caret for a position: editNode(), except that in an empty paragraph it goes in front of the
 *  placeholder. A browser lays what is typed behind a <br> out on a second line. */
export function caretPoint(root: HTMLElement, p: number, o: number): { node: Node; offset: number } | null {
	const at = editNode(root, p, o);
	const before = at?.node.childNodes[at.offset - 1];
	return at && before && asEl(before)?.tagName === "BR" && isMark(before) ? { node: at.node, offset: at.offset - 1 } : at;
}

/** Takes the placeholder out of a paragraph that now has something else to stand on: text, or a <br> of the
 *  browser's own (Chrome adds one to a paragraph it has just emptied). Left there it is a second line on screen. */
export function dropPlaceholders(root: HTMLElement): void {
	for (const div of paraDivs(root)) {
		if (!textNodes(div, []).some((t) => t.data) && !div.querySelector("br:not([data-mk])")) continue;
		for (const mk of Array.from(div.querySelectorAll("br[data-mk]"))) mk.remove();
	}
}

/** Gives every paragraph div that holds no text the look of its paragraph's first run: size, color,
 *  weight and the like, as inline style on the div. An empty paragraph is drawn as a bare placeholder
 *  <br>, and the browser puts what is typed there straight into the div (there is no span), so
 *  without this the first characters come out in the page's default size until the text is read
 *  back and drawn again. After the paragraph is drawn (Enter, opening an empty box) and after an
 *  input that left one empty (everything deleted), the caller runs this; `src` is the paragraphs the
 *  block was drawn from, the same source parasFromDom() styles an empty paragraph from. Only the
 *  editing DOM is touched, never the deck or the resting page. */
export function styleEmptyParas(root: HTMLElement, src: readonly Paragraph[]): void {
	for (const div of paraDivs(root)) {
		if (textNodes(div, []).some((t) => t.data)) continue;
		const para = src[Number(div.dataset.p)];
		if (!para) continue;
		const run = para.runs[0] ?? { text: "" };
		/* The div is a block: no highlight over the whole line, no raised or lowered baseline. */
		const { sup: _sup, sub: _sub, highlight: _hl, ...look } = runStyle(run);
		styleRun(div, { ...look, text: "" }, 18);
	}
}

export interface RangeLike {
	startContainer: Node;
	startOffset: number;
	endContainer: Node;
	endOffset: number;
}

/** The text selection of a DOM range inside `root`, or null when it reaches outside. */
export function readTextSel(root: HTMLElement, r: RangeLike): TextSel | null {
	if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
	/* Select-all puts both ends on the block itself, where no [data-p] can be found: move them to
	   the start of the first and the end of the last paragraph div. */
	const fix = (node: Node, off: number, isEnd: boolean): [Node, number] => {
		if (node !== root) return [node, off];
		const kids = Array.from(root.children);
		if (!kids.length) return [node, off];
		const d = kids[Math.min(Math.max(isEnd ? off - 1 : off, 0), kids.length - 1)] as Element;
		return [d, isEnd ? d.childNodes.length : 0];
	};
	const a = editPos(root, ...fix(r.startContainer, r.startOffset, false));
	const b = editPos(root, ...fix(r.endContainer, r.endOffset, true));
	return a && b ? { p0: a.p, o0: a.o, p1: b.p, o1: b.o } : null;
}

type Item = { text: string; st: RunStyle } | { br: true };
type StyleOf = (key: string) => RunStyle | null;

/** The text pieces and hard breaks of one top-level node of the block, each piece with its style,
 *  and the style of the last piece. */
function readItems(root: HTMLElement, node: Node, s: Paragraph, styleOf: StyleOf): { items: Item[]; last: RunStyle | null } {
	const items: Item[] = [];
	let last: RunStyle | null = null;
	const walk = (n: Node): void => {
		if (n.nodeType === TEXT) {
			const data = (n as Text).data;
			if (!data) return;
			let st: RunStyle | null = null;
			for (let a = asEl(n.parentNode); a && a !== root; a = asEl(a.parentNode)) {
				if (a.dataset.r !== undefined) {
					st = styleOf(a.dataset.r);
					break;
				}
			}
			st = st ?? last ?? runStyle(s.runs[0] ?? {});
			items.push({ text: data, st });
			last = st;
			return;
		}
		const e = asEl(n);
		if (!e || e.dataset.mk !== undefined) return; // bullets and the placeholder <br> of an empty paragraph
		if (e.tagName === "BR") {
			items.push({ br: true }); // pasted lines may arrive as <br>: each one starts a paragraph
			return;
		}
		for (const c of Array.from(e.childNodes)) walk(c);
	};
	const el = asEl(node);
	if (el) for (const c of Array.from(el.childNodes)) walk(c);
	else walk(node);
	/* A <br> with no text behind it draws no line: it is what Chrome puts into an emptied paragraph. */
	const tail = items[items.length - 1];
	if (tail && "br" in tail) items.pop();
	return { items, last };
}

/** Pieces -> paragraphs (one more after every hard break), with the options of source paragraph `s`. */
function itemsToParas(items: readonly Item[], last: RunStyle | null, s: Paragraph): Paragraph[] {
	const out: Paragraph[] = [];
	let cur: Run[] = [];
	const flush = (): void => {
		/* An empty paragraph keeps an empty run styled like the text before it or the source
		   paragraph's first run, never the global default. */
		const empty: Run[] = [{ ...(last ?? runStyle(s.runs[0] ?? {})), text: "" }];
		const p: Paragraph = { align: s.align || "left", runs: cur.length ? cur : empty };
		for (const k of PARA_OPT_KEYS) if (s[k] !== null && s[k] !== undefined) Object.assign(p, { [k]: cloneJson(s[k]) });
		mergeRuns(p);
		out.push(p);
		cur = [];
	};
	for (const it of items) {
		if ("br" in it) flush();
		else cur.push({ ...it.st, text: it.text });
	}
	flush();
	return out;
}

/** The edited text block -> paragraphs. `src` is the element's paragraphs when the block was drawn. `oneLeft` says that
 *  a block without text is one paragraph, however many divs it has: right after a deletion over several paragraphs. */
export function parasFromDom(root: HTMLElement, src: readonly Paragraph[], oneLeft = src.some((p) => paraLen(p) > 0)): Paragraph[] {
	const styleOf: StyleOf = (k) => {
		const [pi, ri] = k.split(":").map(Number);
		const r = src[pi ?? -1]?.runs[ri ?? -1];
		return r ? runStyle(r) : null;
	};
	const paras: Paragraph[] = [];
	let lastPi = 0;
	for (const node of Array.from(root.childNodes)) {
		const el = asEl(node);
		if (node.nodeType === TEXT ? !(node as Text).data : !el) continue;
		if (el?.tagName === "BR") continue; // Chrome leaves a bare <br> after everything is deleted
		/* A div the browser made (Enter is handled by the editor, but pasting or dragging may add
		   one) has no paragraph key and continues the previous paragraph's options. */
		const pi = el?.dataset.p !== undefined ? Number(el.dataset.p) : lastPi;
		lastPi = pi;
		const s = src[pi] ?? src[0] ?? { runs: [] };
		const { items, last } = readItems(root, node, s, styleOf);
		paras.push(...itemsToParas(items, last, s));
	}
	if (!paras.length) {
		const s = src[0] ?? { runs: [] };
		paras.push({ align: s.align || "left", runs: [{ ...runStyle(s.runs[0] ?? {}), text: "" }] });
	}
	/* Selecting all and deleting may leave two empty divs. Empty paragraphs the user made are deliberate and stay, with
	   text between them or without any (K86). */
	if (oneLeft && paras.length > 1 && paras.every((p) => !paraLen(p))) paras.length = 1;
	return paras;
}
