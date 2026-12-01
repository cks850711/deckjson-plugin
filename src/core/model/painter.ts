/* The format painter's rules (K28), free of the DOM: what style an element gives (extractStyle) and
 * what a target takes from it (applyStyle). Style is look, not content: text, position, size and
 * the target's own hyperlinks stay as they are. What an element has not got is carried as "off"
 * (null or missing), so painting also clears the target's shadow, dash, underline and so on. */
import { baseRun, RUN_OPT_KEYS } from "./text";
import { setAllRuns } from "./runs";
import { isLineEl } from "./shapes";
import type { BorderLine, Paragraph, PageElement, Shadow } from "./types";
import { cloneJson, type Rec } from "./util";

/** The first run's look: the four base styles, and each optional style or null when it is off. */
export interface PainterRun {
	bold: boolean;
	italic: boolean;
	color: string;
	sizePt: number;
	[option: string]: unknown;
}

/** A table's cells take the look of the source's first cell. */
export interface PainterCell {
	bold: boolean;
	italic: boolean;
	color: string;
	sizePt: number;
}

/** A key that is missing from the style is one the source's kind of element does not have, and the
 *  target keeps its own. */
export interface PainterStyle {
	opacity?: number | undefined;
	shadow: Shadow | null;
	run?: PainterRun;
	align?: string;
	valign?: string;
	fill?: string | null;
	lineColor?: string | null;
	linePt?: number;
	dash: string | null;
	inset?: number | null;
	nowrap?: boolean;
	border?: BorderLine | null;
	cell?: PainterCell;
}

const rec = (el: PageElement): Rec => el as unknown as Rec;
/** Text boxes and shapes (lines too) are the elements with box styles of their own. */
const boxed = (el: PageElement): boolean => el.type === "text" || el.type === "shape";
const hasParas = (o: Rec): boolean => Array.isArray(o.paras);

/** What `el` gives. A copy: the source may change afterwards. */
export function extractStyle(el: PageElement): PainterStyle {
	const o = rec(el);
	const s: PainterStyle = { opacity: o.opacity as number | undefined, shadow: o.shadow ? cloneJson(o.shadow as Shadow) : null, dash: (o.dash as string | undefined) || null };
	if (hasParas(o)) {
		const b = baseRun(el);
		const run: PainterRun = { bold: !!b.bold, italic: !!b.italic, color: b.color as string, sizePt: b.sizePt as number };
		/* The link is content, not style, so it is neither taken nor cleared. */
		for (const k of RUN_OPT_KEYS) if (k !== "link") run[k] = b[k] !== null && b[k] !== undefined ? cloneJson(b[k]) : null;
		Object.assign(s, { run, align: b.align as string, valign: (o.valign as string | undefined) || "top", inset: (o.inset as number | undefined) || null, nowrap: !!o.nowrap });
	}
	if (!isLineEl(el) && "fill" in o) s.fill = o.fill as string | null;
	if ("lineColor" in o) s.lineColor = o.lineColor as string | null;
	if (o.linePt !== null && o.linePt !== undefined) s.linePt = o.linePt as number;
	if (el.type === "table") {
		const cell: Rec = (o.cells as Rec[][] | undefined)?.[0]?.[0] ?? {};
		s.border = o.border ? { ...(o.border as BorderLine) } : null;
		s.cell = { bold: !!cell.bold, italic: !!cell.italic, color: (cell.color as string | undefined) || "1A1A1A", sizePt: (cell.sizePt as number | undefined) || 12 };
	}
	return s;
}

const setOrDelete = (o: Rec, key: string, v: unknown): void => {
	if (v === null || v === undefined || v === false) delete o[key];
	else o[key] = v;
};

function paintText(el: PageElement, s: PainterStyle): void {
	const o = rec(el);
	const run = s.run;
	if (hasParas(o) && run) {
		const align = s.align;
		setAllRuns(o.paras as Paragraph[], (r, p) => {
			const t = r as unknown as Rec;
			Object.assign(t, { bold: run.bold, italic: run.italic, color: run.color, sizePt: run.sizePt });
			for (const k of RUN_OPT_KEYS) if (k !== "link") setOrDelete(t, k, run[k] ? cloneJson(run[k]) : null);
			if (align) p.align = align;
		});
	}
	if (hasParas(o) && "inset" in s) {
		setOrDelete(o, "inset", s.inset);
		setOrDelete(o, "nowrap", s.nowrap ? true : null);
	}
}

function paintBox(el: PageElement, s: PainterStyle): void {
	const o = rec(el);
	if (s.valign !== undefined) o.valign = s.valign;
	if ("fill" in s && !isLineEl(el)) o.fill = s.fill;
	if ("lineColor" in s) o.lineColor = s.lineColor;
	if ("linePt" in s) o.linePt = s.linePt;
	setOrDelete(o, "dash", s.dash);
}

/** Gives `el` the look in `s`, as one change to the element (the caller records the undo step). */
export function applyStyle(el: PageElement, s: PainterStyle): void {
	const o = rec(el);
	setOrDelete(o, "opacity", s.opacity);
	setOrDelete(o, "shadow", s.shadow ? cloneJson(s.shadow) : null);
	paintText(el, s);
	if (boxed(el)) paintBox(el, s);
	if (el.type === "table" && s.cell) {
		const cell = s.cell;
		for (const row of (o.cells as Rec[][] | undefined) ?? []) for (const c of row) Object.assign(c, { bold: cell.bold, italic: cell.italic, color: cell.color, sizePt: cell.sizePt });
		if ("border" in s) o.border = s.border ? { ...s.border } : null;
	}
}
