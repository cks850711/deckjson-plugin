/* Selection rules of the editor canvas, kept free of the DOM so they can be tested in Node: what a
 * press on the slide selects, what a marquee hits, which handles a selection shows, and how far an
 * arrow key nudges. The editor measures what only the DOM knows (a table's drawn height) and passes
 * it in as `sizeOf`. */
import { isLineEl } from "./shapes";

/** The fields of a page element these rules read. Elements of unknown types may lack the numbers;
 *  they then never hit a marquee. */
export interface SelectableElement {
	id: string;
	type: unknown;
	x?: unknown;
	y?: unknown;
	w?: unknown;
	h?: unknown;
	shape?: unknown;
	groupId?: unknown;
	locked?: unknown;
	colW?: unknown;
	rowH?: unknown;
}

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export type SizeOf = (el: SelectableElement) => { w: number; h: number };

/** A marquee no larger than this (in slide pixels, both ways) was a click, not a drag. */
export const MARQUEE_MIN = 3;

const sum = (v: unknown): number => (Array.isArray(v) ? v.reduce((a: number, b) => a + Number(b), 0) : 0);

/** Size from the deck alone. A table's text may wrap and make its rows taller than `rowH`; the
 *  editor measures the drawn table for that and only falls back to this. */
export function modelSize(el: SelectableElement): { w: number; h: number } {
	if (el.type === "table") return { w: sum(el.colW), h: sum(el.rowH) };
	return { w: Number(el.w), h: Number(el.h) };
}

export function rectHit(a: Box, b: Box): boolean {
	return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function groupBBox(els: readonly SelectableElement[], sizeOf: SizeOf): Box {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const el of els) {
		const { w, h } = sizeOf(el);
		const x = Number(el.x);
		const y = Number(el.y);
		x0 = Math.min(x0, x);
		y0 = Math.min(y0, y);
		x1 = Math.max(x1, x + w);
		y1 = Math.max(y1, y + h);
	}
	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Ids in order, without duplicates and without ids that are not among `els`. */
export function liveSelection(ids: readonly string[], els: readonly SelectableElement[]): string[] {
	const present = new Set(els.map((e) => e.id));
	return [...new Set(ids)].filter((id) => present.has(id));
}

/** All elements sharing `el`'s group, or `el` alone. */
export function groupMembers(els: readonly SelectableElement[], el: SelectableElement): SelectableElement[] {
	return el.groupId ? els.filter((e) => e.groupId === el.groupId) : [el];
}

export interface PointerDownInput {
	/** Id of the element under the pointer, or null for blank space. */
	hitId: string | null;
	selIds: readonly string[];
	elements: readonly SelectableElement[];
	shift: boolean;
	meta: boolean;
	ctrl: boolean;
}

/** What a press on the slide does. "toggle" ends there; "select" may continue as a drag that moves
 *  one element ("move") or the whole selection ("gmove"); "marquee" starts a rectangle selection. */
export type PointerDownAction =
	| { kind: "toggle"; selection: string[] }
	| { kind: "select"; selection: string[]; drag: "move" | "gmove" }
	| { kind: "marquee"; selection: string[]; add: boolean };

export function pointerDownAction(input: PointerDownInput): PointerDownAction {
	const { elements: els, selIds } = input;
	const hit = input.hitId === null ? undefined : els.find((e) => e.id === input.hitId);
	if (!hit || hit.locked) {
		/* Only Shift keeps the selection for a marquee; Cmd and Ctrl do not (as in the reference). */
		return { kind: "marquee", selection: input.shift ? liveSelection(selIds, els) : [], add: input.shift };
	}
	const members = groupMembers(els, hit).map((m) => m.id);
	if (input.shift || input.meta || input.ctrl) {
		const s = new Set(selIds);
		const had = s.has(hit.id);
		for (const id of members) {
			if (had) s.delete(id);
			else s.add(id);
		}
		return { kind: "toggle", selection: liveSelection([...s], els) };
	}
	if (hit.groupId) {
		const same = selIds.length === members.length && members.every((id) => selIds.includes(id));
		return { kind: "select", selection: same ? liveSelection(selIds, els) : members, drag: "gmove" };
	}
	if (selIds.length > 1 && selIds.includes(hit.id)) return { kind: "select", selection: liveSelection(selIds, els), drag: "gmove" };
	return { kind: "select", selection: [hit.id], drag: "move" };
}

/** What a press of the right button selects (K78): what the left button would, but a selection of several that
 *  holds the element, with its whole group, stays. */
export function menuSelection(input: Pick<PointerDownInput, "hitId" | "selIds" | "elements">): string[] {
	const { elements: els, selIds } = input;
	const hit = els.find((e) => e.id === input.hitId);
	if (hit && !hit.locked && selIds.length > 1 && groupMembers(els, hit).every((m) => selIds.includes(m.id))) return liveSelection(selIds, els);
	return pointerDownAction({ ...input, shift: false, meta: false, ctrl: false }).selection;
}

export function marqueeRect(ox: number, oy: number, cx: number, cy: number): Box {
	return { x: Math.min(ox, cx), y: Math.min(oy, cy), w: Math.abs(cx - ox), h: Math.abs(cy - oy) };
}

export interface MarqueeInput {
	rect: Box;
	/** The selection when the marquee started (kept only when `add`). */
	base: readonly string[];
	add: boolean;
	elements: readonly SelectableElement[];
	sizeOf: SizeOf;
}

/** The selection a released marquee leaves, or null when the marquee was too small to count.
 *  Hidden elements are hit too, as in the reference implementation. */
export function marqueeSelection(input: MarqueeInput): string[] | null {
	const { rect } = input;
	if (!(rect.w > MARQUEE_MIN || rect.h > MARQUEE_MIN)) return null;
	const hits = input.elements
		.filter((el) => {
			const { w, h } = input.sizeOf(el);
			return rectHit({ x: Number(el.x), y: Number(el.y), w, h }, rect);
		})
		.map((el) => el.id);
	return liveSelection(input.add ? [...input.base, ...hits] : hits, input.elements);
}

export type HandleDir = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export const BOX_DIRS: readonly HandleDir[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const CORNER_DIRS: readonly HandleDir[] = ["nw", "ne", "se", "sw"];

/** Which handles a selection shows: a group box with four corners, two end handles for a line, four
 *  corners for an image (it keeps its aspect ratio), eight for everything else. */
export function handleSpec(sel: readonly SelectableElement[]): { kind: "box" | "line" | "group"; dirs: HandleDir[] } | null {
	if (sel.length > 1) return { kind: "group", dirs: [...CORNER_DIRS] };
	const el = sel[0];
	if (!el) return null;
	if (isLineEl(el)) return { kind: "line", dirs: [] };
	return { kind: "box", dirs: el.type === "image" ? [...CORNER_DIRS] : [...BOX_DIRS] };
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

/** Offset an arrow key moves the selection by: 1 px, 10 px with Shift. */
export function nudgeOffset(key: string, shift: boolean): [number, number] | null {
	if (!Object.prototype.hasOwnProperty.call(ARROWS, key)) return null;
	const v = ARROWS[key];
	if (!v) return null;
	const step = shift ? 10 : 1;
	return [v[0] * step, v[1] * step];
}
