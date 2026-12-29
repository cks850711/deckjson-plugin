/* What the shape editor (K32) keeps while it is open, and the pieces everything else in it shares: the
 * session (nodes, tool, selection, undo stacks), the panel's nodes, the editor's own undo, and the
 * snapshot `debugState().geom` hands out. The editor's undo is a stack of its own, apart from the
 * slide's: Ctrl+Z inside it steps back one point, and the whole session becomes one step of the
 * slide's history only when OK is pressed. State is kept per instance in a WeakMap. */
import { cloneSubs } from "../core/model/geom-ops";
import type { GNode, GSub, Pt } from "../core/model/geom-nodes";
import type { EditorInstance } from "./instance";

export type GeomTool = "pen" | "edit";
export type Handle = "hIn" | "hOut";

/** `from`: where the node and its handles were at the press; empty for a node the press has just put down. */
interface Held {
	pointerId: number;
	node: GNode;
	from: Pt[];
	moved: boolean;
}

/** What a pointer drag in the canvas is doing. */
export type GeomDrag = Held & ({ mode: "pen" } | { mode: "node" } | { mode: "handle"; side: Handle });

export interface GeomSession {
	/** Id of the shape being edited; it is looked up again when saving (an undo of the slide replaces the objects). */
	id: string;
	subs: GSub[];
	/** The subpath the pen is drawing, not yet ended. */
	cur: GSub | null;
	tool: GeomTool;
	sel: [number, number] | null;
	W: number;
	H: number;
	/** The element's size when the editor was opened: one path unit was one pixel of it. */
	size: Pt;
	/** Path units around the frame that a point can be dragged into, on each side. */
	room: Pt;
	/** The points and handles that a drag left outside the frame (`outKey`). Only these make the frame grow on OK: one that
	 *  was outside before, or that a toggle put there, leaves it as it is. An undo needs no care, the point is then gone. */
	out: Set<string>;
	/** Screen pixels per path unit. */
	S: number;
	undo: GSub[][];
	redo: GSub[][];
	drag: GeomDrag | null;
	/** Set while the 400-point question is open, so a second press on OK does not ask again. */
	saving: boolean;
}

export interface GeomUi {
	panel: HTMLElement;
	svg: SVGSVGElement;
	pen: HTMLElement;
	edit: HTMLElement;
	undo: HTMLButtonElement;
	redo: HTMLButtonElement;
	snap: HTMLInputElement;
	grid: HTMLSelectElement;
	info: HTMLElement;
	/** The dashed line from the pen's last point to the pointer, or null. */
	rubber: SVGPathElement | null;
	/** The last press on the canvas, to tell a double-click (a second press close to the first). */
	last: { t: number; x: number; y: number; target: string };
	/** Time of the last toggle or path end made by hand-detected double press (the native dblclick that may follow is ignored). */
	handled: number;
	session: GeomSession | null;
}

export const geomUis = new WeakMap<EditorInstance, GeomUi>();

export const geomSession = (ed: EditorInstance): GeomSession | null => geomUis.get(ed)?.session ?? null;
export const geomOpen = (ed: EditorInstance): boolean => geomSession(ed) !== null;

const outKey = (p: Pt): string => `${String(p[0])},${String(p[1])}`;
export const partsOf = (n: GNode): Pt[] => [[n.x, n.y] as Pt, n.hIn, n.hOut].filter((p): p is Pt => p !== null);

/** The same place in the file, which keeps two decimals. */
const same = (a: Pt, b: Pt): boolean => Math.abs(a[0] - b[0]) < 0.005 && Math.abs(a[1] - b[1]) < 0.005;

/** Remembers what the drag in hand has put outside the frame. A part that is where it was at the press was not put
 *  there by this drag: it counts only if an earlier one did. */
export function noteOut(g: GeomSession): void {
	if (!g.drag) return;
	const W = Math.max(g.W, g.size[0]);
	const H = Math.max(g.H, g.size[1]);
	for (const p of partsOf(g.drag.node)) {
		if (p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H) continue;
		const was = g.drag.from.find((q) => same(q, p));
		if (!was || g.out.has(outKey(was))) g.out.add(outKey(p));
	}
}

/** Whether something that was dragged out of the frame is (still, or again) in the path. */
export const pulledOut = (g: GeomSession): boolean => g.out.size > 0 && g.subs.some((s) => s.nodes.some((n) => partsOf(n).some((p) => g.out.has(outKey(p)))));

/** The undo limit of the editor's own history. */
const LIMIT = 80;

/** Records the nodes as they are now as an undo step and ends the redo side. */
export function pushStep(g: GeomSession): void {
	g.undo.push(cloneSubs(g.subs));
	if (g.undo.length > LIMIT) g.undo.shift();
	g.redo.length = 0;
}

/** One step back (`from` = undo) or forward (`from` = redo); the selection and the open path are dropped. */
export function stepHistory(g: GeomSession, back: boolean): boolean {
	const from = back ? g.undo : g.redo;
	const to = back ? g.redo : g.undo;
	const s = from.pop();
	if (!s) return false;
	to.push(cloneSubs(g.subs));
	g.subs = s;
	g.cur = null;
	g.sel = null;
	return true;
}

/** The model for `debugState().geom`: `{ open: false }` when closed. */
export function geomDebug(ed: EditorInstance): { open: boolean } & Record<string, unknown> {
	const g = geomSession(ed);
	if (!g) return { open: false };
	return {
		open: true,
		tool: g.tool,
		sel: g.sel ? [...g.sel] : null,
		cur: g.cur ? g.subs.indexOf(g.cur) : null,
		W: g.W,
		H: g.H,
		undo: g.undo.length,
		redo: g.redo.length,
		subs: cloneSubs(g.subs),
	};
}
