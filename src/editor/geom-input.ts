/* Pointer input on the shape editor's canvas (K32), all on the canvas node itself: a drag keeps arriving
 * through pointer capture, so nothing listens on the document.
 *
 * Pen: a press puts an anchor down; dragging more than 4 screen pixels pulls out two mirrored handles
 * (a smooth anchor), less is a corner; pressing the yellow start closes the path and ends it. Edit
 * tool: a press on an anchor selects it and drags it with its handles, a press on a handle bends the
 * curve (the other side mirrors, Alt splits them), a press on a segment cuts it in half.
 *
 * Points can be put in the room around the frame (K97); what a drag leaves there is remembered for OK.
 *
 * Double-click: the reference redraws the anchor on the first press, so a real double-click never reaches
 * it and its toggle and its "end the path" never work with a mouse. Here the second press within 450 ms
 * and 8 px of the first is taken as the double-click, and a `dblclick` event is honoured too (the
 * comparison harness sends one). A `dblclick` that follows a double press already handled is ignored. */
import { moveHandle, moveNode, penHandle, snapPoint, splitSegment, toggleNode } from "../core/model/geom-ops";
import type { Pt } from "../core/model/geom-nodes";
import { noteOut, partsOf, pushStep, type GeomDrag, type GeomSession, type GeomUi } from "./geom-state";
import { PAD, drawGeom, gridStepOf } from "./geom-view";
import type { EditorInstance } from "./instance";
import { isElement } from "./realm";

const DBL_MS = 450;
const DBL_PX = 8;
/** Screen pixels a pen drag has to cover before it counts as a drag. */
const DRAG_PX = 4;

function local(ui: GeomUi, g: GeomSession, e: { clientX: number; clientY: number }): Pt {
	const r = ui.svg.getBoundingClientRect();
	return [(e.clientX - r.left - PAD) / g.S, (e.clientY - r.top - PAD) / g.S];
}

/** Where a point lands: on the grid, in the frame or the room around it. An anchor let go just outside the frame stays on its
 *  edge; a handle does not. */
const snapped = (ui: GeomUi, g: GeomSession, p: Pt, edge = true): Pt => snapPoint(p, ui.snap.checked, gridStepOf(ui), g.W, g.H, { x: g.room[0], y: g.room[1], edge });

/** Whether this press is the second of a double-click on the same thing; remembers the press either way. */
function doublePress(ui: GeomUi, e: PointerEvent, target: string): boolean {
	const l = ui.last;
	const dbl = l.target === target && e.timeStamp - l.t < DBL_MS && Math.hypot(e.clientX - l.x, e.clientY - l.y) < DBL_PX;
	ui.last = dbl ? { t: 0, x: 0, y: 0, target: "" } : { t: e.timeStamp, x: e.clientX, y: e.clientY, target };
	if (dbl) ui.handled = e.timeStamp;
	return dbl;
}

function startDrag(ui: GeomUi, g: GeomSession, e: PointerEvent, d: GeomDrag): void {
	g.drag = d;
	try {
		ui.svg.setPointerCapture(e.pointerId);
	} catch {
		/* Without capture the drag still follows the pointer over the canvas. */
	}
}

const intOf = (n: Element | null, k: string): number => Number(n?.getAttribute(k) ?? -1);

function pressAnchor(ed: EditorInstance, ui: GeomUi, g: GeomSession, e: PointerEvent, node: Element): void {
	const si = intOf(node, "data-si");
	const ni = intOf(node, "data-ni");
	const sub = g.subs[si];
	const nd = sub?.nodes[ni];
	if (!sub || !nd) return;
	if (g.tool === "pen") {
		/* The yellow start closes the path. */
		if (node.getAttribute("data-first") === "true") {
			pushStep(g);
			sub.closed = true;
			g.cur = null;
			drawGeom(ed);
			return;
		}
		/* The first press of a real double-click drew an anchor under the pointer, so the second press lands on that
		   anchor and not on the empty canvas: it ends the path the same way (T09, measured in Obsidian). */
		if (doublePress(ui, e, "canvas") && g.cur) {
			g.cur = null;
			drawGeom(ed);
		}
		return;
	}
	g.sel = [si, ni];
	if (doublePress(ui, e, `a:${String(si)}:${String(ni)}`)) {
		pushStep(g);
		toggleNode(sub, ni);
		drawGeom(ed);
		return;
	}
	/* The reference saves an undo step at every press on an anchor, even one that moves nothing, and
	   the comparison cases count it; it is kept as it is. */
	pushStep(g);
	startDrag(ui, g, e, { pointerId: e.pointerId, mode: "node", node: nd, from: partsOf(nd), moved: false });
	drawGeom(ed);
}

function pressCanvas(ed: EditorInstance, ui: GeomUi, g: GeomSession, e: PointerEvent): void {
	if (g.tool !== "pen") {
		g.sel = null;
		drawGeom(ed);
		return;
	}
	if (doublePress(ui, e, "canvas") && g.cur) {
		g.cur = null;
		drawGeom(ed);
		return;
	}
	const p = snapped(ui, g, local(ui, g, e));
	pushStep(g);
	if (!g.cur) {
		g.cur = { nodes: [], closed: false };
		g.subs.push(g.cur);
	}
	const node = { x: p[0], y: p[1], hIn: null, hOut: null };
	g.cur.nodes.push(node);
	startDrag(ui, g, e, { pointerId: e.pointerId, mode: "pen", node, from: [], moved: false });
	drawGeom(ed);
}

function onDown(ed: EditorInstance, ui: GeomUi, e: PointerEvent): void {
	const g = ui.session;
	if (!g || e.button !== 0) return;
	const node = isElement(e.target) ? e.target.closest("[data-role]") : null;
	const role = node?.getAttribute("data-role");
	if (role === "geom-anchor" && node) pressAnchor(ed, ui, g, e, node);
	else if (role === "geom-handle" && node) {
		const nd = g.subs[intOf(node, "data-si")]?.nodes[intOf(node, "data-ni")];
		const side = node.getAttribute("data-side");
		if (!nd || (side !== "hIn" && side !== "hOut")) return;
		pushStep(g);
		startDrag(ui, g, e, { pointerId: e.pointerId, mode: "handle", node: nd, from: partsOf(nd), side, moved: false });
	} else if (role === "geom-segment" && node && g.tool === "edit") {
		const si = intOf(node, "data-si");
		const sub = g.subs[si];
		if (!sub) return;
		pushStep(g);
		g.sel = [si, splitSegment(sub, intOf(node, "data-ni"))];
		drawGeom(ed);
	} else pressCanvas(ed, ui, g, e);
}

function dragMove(ui: GeomUi, g: GeomSession, d: GeomDrag, e: PointerEvent): void {
	const raw = local(ui, g, e);
	const p = snapped(ui, g, raw, d.mode === "node");
	const n = d.node;
	if (d.mode === "pen") {
		if (!d.moved && Math.hypot((raw[0] - n.x) * g.S, (raw[1] - n.y) * g.S) < DRAG_PX) return;
		d.moved = true;
		penHandle(n, p);
	} else if (d.mode === "node") moveNode(n, p);
	else moveHandle(n, d.side, p, e.altKey);
}

function onMove(ed: EditorInstance, ui: GeomUi, e: PointerEvent): void {
	const g = ui.session;
	if (!g) return;
	const d = g.drag;
	if (d) {
		if (d.pointerId !== e.pointerId) return;
		dragMove(ui, g, d, e);
		drawGeom(ed);
		return;
	}
	const last = g.cur?.nodes[g.cur.nodes.length - 1];
	if (g.tool !== "pen" || !last || !ui.rubber) return;
	const p = snapped(ui, g, local(ui, g, e));
	const X = (v: number): number => PAD + v * g.S;
	const c = last.hOut;
	ui.rubber.setAttribute("d", `M${String(X(last.x))},${String(X(last.y))}${c ? `C${String(X(c[0]))},${String(X(c[1]))},${String(X(p[0]))},${String(X(p[1]))},` : "L"}${String(X(p[0]))},${String(X(p[1]))}`);
}

function onUp(ed: EditorInstance, ui: GeomUi): void {
	const g = ui.session;
	if (!g?.drag) return;
	noteOut(g);
	g.drag = null;
	drawGeom(ed);
}

/** A `dblclick` event: toggles the anchor under it (edit tool) or ends the path being drawn (pen on empty canvas). */
function onDblClick(ed: EditorInstance, ui: GeomUi, e: MouseEvent): void {
	const g = ui.session;
	if (!g || e.timeStamp - ui.handled < DBL_MS + 50) return;
	const node = isElement(e.target) ? e.target.closest("[data-role]") : null;
	if (node?.getAttribute("data-role") === "geom-anchor") {
		const si = intOf(node, "data-si");
		const sub = g.subs[si];
		if (g.tool !== "edit" || !sub) return;
		g.sel = [si, intOf(node, "data-ni")];
		pushStep(g);
		toggleNode(sub, intOf(node, "data-ni"));
		drawGeom(ed);
	} else if (g.tool === "pen" && g.cur) {
		g.cur = null;
		drawGeom(ed);
	}
}

export function attachGeomInput(ed: EditorInstance, ui: GeomUi): void {
	const svg = ui.svg as unknown as HTMLElement;
	ed.listen(svg, "pointerdown", (e) => onDown(ed, ui, e));
	ed.listen(svg, "pointermove", (e) => onMove(ed, ui, e));
	ed.listen(svg, "pointerup", () => onUp(ed, ui));
	ed.listen(svg, "pointercancel", () => onUp(ed, ui));
	ed.listen(svg, "dblclick", (e) => onDblClick(ed, ui, e));
}
