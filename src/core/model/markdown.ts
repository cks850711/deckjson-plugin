/* Markdown input sugar. Paragraphs and table cells may carry "md": "**bold** and ==mark==";
 * normalization expands it into runs and deletes the md key, so saved files never contain markdown.
 * Run `text` is always literal and never parsed: decks whose content contains ** (code, maths,
 * file names) must not be rewritten.
 *
 * Always recognized: **bold**, *italic*, [text](url), [text](#3) (jump to slide 3). Can be turned
 * off per deck (deck.markdown.syntax): ~~strike~~, ==highlight==, and the tags <sub> <sup> <u>
 * <mark>. Marks nest freely (==**key**==, **H<sub>2</sub>O**).
 *
 * Pairing follows CommonMark's delimiter-run algorithm with relaxed flanking rules: only "not
 * followed / preceded by whitespace", punctuation is ignored. The strict rule fails constantly in
 * CJK text, where a closing ** is often preceded by punctuation and followed by a letter. Only ~~
 * and == of length exactly two count: a single ~ means different things in different dialects, so
 * it stays literal. Tags must be one of the four above, without attributes, and paired. */
import type { MarkdownOptions, Run } from "./types";
import { runStyle, sameStyle } from "./text";
import type { Rec } from "./util";

const MD_ESC = "*~=[]()\\<>$";
const mdUnesc = (t: string): string => t.replace(/\\([*~=[\]()\\<>$])/g, "$1");

interface Item {
	ch: string;
	st: Rec;
	drop?: boolean;
}

interface Delim {
	c: string;
	idx: number[];
	lo: number;
	hi: number;
	canOpen: boolean;
	canClose: boolean;
	active: boolean;
}

interface Tag {
	at: number;
	name: string;
	close: boolean;
}

interface Range {
	a: number;
	b: number;
	st: Rec;
}

interface Scan {
	items: Item[];
	delims: Delim[];
	tags: Tag[];
}

const ws = (c: string | undefined): boolean => c === undefined || c === "" || /\s/.test(c);

/** Expands markdown into runs styled from `styleSrc`, merging neighbours of equal style. */
export function mdToRuns(str: unknown, styleSrc: object | undefined, opts: MarkdownOptions): Run[] {
	const base = runStyle(styleSrc ?? {});
	const runs: Run[] = [];
	for (const it of mdItems(String(str), opts)) {
		const r = { ...base, ...it.st, text: it.ch } as Run;
		const last = runs[runs.length - 1];
		if (last && sameStyle(last, r)) last.text += it.ch;
		else runs.push(r);
	}
	if (!runs.length) runs.push({ ...base, text: "" });
	return runs;
}

/* String -> [{ch, st}] where st is the style added to that character. Styles are recorded per
   character, so marks may overlap: each matched pair only records "characters a..b get style X",
   and all ranges are applied at the end. */
function mdItems(s: string, o: MarkdownOptions): Item[] {
	const scan = scanItems(s, o);
	const ranges = pairDelims(scan, o);
	pairTags(scan, o, ranges);
	// Outer ranges first, inner last: sub and sup exclude each other and the inner one wins.
	ranges.sort((x, y) => y.b - y.a - (x.b - x.a));
	for (const r of ranges)
		for (let q = r.a; q < r.b; q++) {
			const item = scan.items[q];
			if (!item) continue;
			const st = item.st;
			if (r.st.sub) delete st.sup;
			if (r.st.sup) delete st.sub;
			for (const k of Object.keys(r.st)) st[k] = r.st[k];
		}
	return scan.items.filter((it) => !it.drop);
}

function scanLink(s: string, i: number, o: MarkdownOptions, items: Item[]): number {
	const m = /^\[((?:\\.|[^\]\\\n])+)\]\(((?:\\.|[^)\\\n])+)\)/.exec(s.slice(i));
	if (!m) return 0;
	const u = (m[2] ?? "").trim();
	const link = u.startsWith("#") ? { slide: Math.max(1, Math.round(Number(u.slice(1))) || 1) } : { url: mdUnesc(u) };
	// Marks inside the link text pair among themselves, not with marks outside (as in CommonMark).
	for (const it of mdItems(m[1] ?? "", o)) items.push({ ch: it.ch, st: { ...it.st, link } });
	return m[0].length;
}

function scanDelim(s: string, i: number, c: string, scan: Scan): number {
	let j = i;
	while (s[j] === c) j++;
	const len = j - i;
	if (c === "*" || len === 2) {
		const d: Delim = { c, idx: [], lo: 0, hi: len, canOpen: !ws(s[j]), canClose: !ws(s[i - 1]), active: true };
		for (let k = 0; k < len; k++) {
			d.idx.push(scan.items.length);
			scan.items.push({ ch: c, st: {} });
		}
		scan.delims.push(d);
	} else for (let k = 0; k < len; k++) scan.items.push({ ch: c, st: {} });
	return j;
}

function scanItems(s: string, o: MarkdownOptions): Scan {
	const scan: Scan = { items: [], delims: [], tags: [] };
	const items = scan.items;
	let i = 0;
	while (i < s.length) {
		const c = s.charAt(i);
		const next = s[i + 1];
		if (c === "\\" && next !== undefined && MD_ESC.includes(next)) {
			items.push({ ch: next, st: {} });
			i += 2;
			continue;
		}
		if (c === "[") {
			const n = scanLink(s, i, o, items);
			if (n) {
				i += n;
				continue;
			}
		}
		if (c === "<" && o.syntax.html) {
			const m = /^<(\/?)(sub|sup|u|mark)>/i.exec(s.slice(i));
			if (m) {
				scan.tags.push({ at: items.length, name: (m[2] ?? "").toLowerCase(), close: !!m[1] });
				items.push({ ch: m[0], st: {} });
				i += m[0].length;
				continue;
			}
		}
		if (c === "*" || (c === "~" && o.syntax.strike) || (c === "=" && o.syntax.mark)) {
			i = scanDelim(s, i, c, scan);
			continue;
		}
		items.push({ ch: c, st: {} });
		i++;
	}
	return scan;
}

function dropAt(items: Item[], idx: number | undefined): void {
	const it = idx === undefined ? undefined : items[idx];
	if (it) it.drop = true;
}

/* Left to right, each closer looks back for the nearest opener of the same kind; once matched,
   every unmatched delimiter between the two becomes literal. */
function pairDelims(scan: Scan, o: MarkdownOptions): Range[] {
	const { items, delims } = scan;
	const ranges: Range[] = [];
	for (let k = 0; k < delims.length; k++) {
		const cl = delims[k];
		if (!cl || !cl.canClose) continue;
		while (cl.active && cl.hi > cl.lo) {
			let f = k - 1;
			for (; f >= 0; f--) {
				const d = delims[f];
				if (d && d.active && d.c === cl.c && d.canOpen && d.hi > d.lo) break;
			}
			const op = f >= 0 ? delims[f] : undefined;
			if (!op) break;
			const n = cl.c !== "*" ? 2 : op.hi - op.lo >= 2 && cl.hi - cl.lo >= 2 ? 2 : 1;
			const a = (op.idx[op.hi - 1] ?? 0) + 1;
			const b = cl.idx[cl.lo] ?? 0;
			for (let q = 0; q < n; q++) {
				dropAt(items, op.idx[op.hi - 1 - q]);
				dropAt(items, cl.idx[cl.lo + q]);
			}
			op.hi -= n;
			cl.lo += n;
			for (let q = f + 1; q < k; q++) {
				const d = delims[q];
				if (d) d.active = false;
			}
			const st: Rec = cl.c === "~" ? { strike: true } : cl.c === "=" ? { highlight: o.highlight } : n === 2 ? { bold: true } : { italic: true };
			ranges.push({ a, b, st });
		}
	}
	return ranges;
}

function pairTags(scan: Scan, o: MarkdownOptions, ranges: Range[]): void {
	const tagStyle = (name: string): Rec =>
		name === "sub" ? { sub: true } : name === "sup" ? { sup: true } : name === "u" ? { underline: true } : { highlight: o.highlight };
	const open = new Map<string, Tag[]>();
	for (const t of scan.tags) {
		const stack = open.get(t.name) ?? [];
		open.set(t.name, stack);
		if (!t.close) {
			stack.push(t);
			continue;
		}
		const op = stack.pop();
		if (!op) continue; // a closing tag without an opener stays literal
		dropAt(scan.items, op.at);
		dropAt(scan.items, t.at);
		ranges.push({ a: op.at + 1, b: t.at, st: tagStyle(t.name) });
	}
}
