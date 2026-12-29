/* Opening, saving and closing the shape editor (K32), its toolbar buttons and its keys.
 *
 * Opening a custom geometry turns its points into nodes in the shape's size right now. A shape with an
 * arc asks first (the arc becomes cubic curves for good); refusing leaves the editor closed. OK writes
 * the nodes back as the shape's own custom geometry (two decimals, cubic curves, a subpath of one node
 * dropped; more than 400 points asks first) as one step of the slide's undo; cancel, the cross and an
 * Escape with no path being drawn close without saving. When a point was dragged out of the frame, OK makes the
 * shape's frame larger and moves the path inside it, so that all other points stay where they are on the slide (K97). The shape is looked up again by id when saving. */
import { CUST_MAX_PTS, normPoints } from "../core/model/normalize-media";
import { flipSub, removeNode } from "../core/model/geom-ops";
import { grownFrame, mapSubs, roomAround } from "../core/model/geom-frame";
import { pointsToSubs, scaledPoints, subsToPoints } from "../core/model/geom-nodes";
import type { PageElement, ShapeElement } from "../core/model/types";
import { attachGeomInput } from "./geom-input";
import { geomSession, geomUis, noteOut, pulledOut, pushStep, stepHistory, type GeomSession, type GeomUi } from "./geom-state";
import { PAD, buildGeomPanel, drawGeom, placeRoom } from "./geom-view";
import type { EditorInstance } from "./instance";
import { sorterOpen, syncSorterButton } from "./sorter-state";

const isCust = (e: PageElement | undefined): e is ShapeElement => e?.type === "shape" && e.shape === "custGeom";

function findShape(ed: EditorInstance, id: string): ShapeElement | null {
	const all = [...ed.deck.pages.flatMap((p) => p.elements), ...(ed.deck.master?.elements ?? [])];
	const el = all.find((e) => e.id === id);
	return isCust(el) ? el : null;
}

/** Asks through the shell's confirm; without one the answer is no. */
export async function ask(ed: EditorInstance, message: string): Promise<boolean> {
	return ed.services.confirm ? await ed.services.confirm(message) : false;
}

export function closeGeom(ed: EditorInstance): void {
	const ui = geomUis.get(ed);
	if (!ui) return;
	ui.session = null;
	ui.rubber = null;
	ui.panel.hidden = true;
	ui.svg.replaceChildren();
	syncSorterButton(ed);
}

/** Writes a path that was dragged out of the frame together with a larger frame. False when the frame can stay. */
function saveGrown(g: GeomSession, el: ShapeElement): boolean {
	noteOut(g);
	if (!pulledOut(g)) return false;
	/* The shape may have been resized since the editor was opened: the properties panel stays usable. */
	const scale = (now: number, then: number): number => (then > 0 && now > 0 ? now / then : 1);
	const subs = mapSubs(g.subs, scale(el.w, g.size[0]), scale(el.h, g.size[1]), 0, 0);
	const grown = grownFrame(el, subs);
	if (!grown) return false;
	const { box, move } = grown;
	el.x = box.x;
	el.y = box.y;
	el.w = box.w;
	el.h = box.h;
	el.pathW = Math.max(1, box.w);
	el.pathH = Math.max(1, box.h);
	el.points = normPoints(subsToPoints(mapSubs(subs, 1, 1, move[0], move[1])), el.pathW, el.pathH) as unknown as ShapeElement["points"];
	return true;
}

/** Writes the nodes into the shape and closes; asks first when there are more than 400 points. */
export async function saveGeom(ed: EditorInstance): Promise<void> {
	const g = geomSession(ed);
	if (!g || g.saving) return;
	const pts = subsToPoints(g.subs.filter((s) => s.nodes.length > 1));
	if (pts.length > CUST_MAX_PTS) {
		g.saving = true;
		const yes = await ask(ed, ed.t("共 {0} 個點，超過上限 {1}，多的會被截掉。仍要套用嗎？", pts.length, CUST_MAX_PTS));
		g.saving = false;
		if (!yes || geomSession(ed) !== g) return;
	}
	const el = findShape(ed, g.id);
	if (el) {
		ed.commitUndo();
		if (!saveGrown(g, el)) {
			el.pathW = g.W;
			el.pathH = g.H;
			el.points = normPoints(pts, g.W, g.H) as unknown as ShapeElement["points"];
		}
	}
	closeGeom(ed);
	void ed.render();
}

/** Screen pixels per path unit: as big as fits a 560 x 420 area (the frame and the room around it), at most 4 and at least 0.25. In
 *  sixteenths, so that a pointer halfway between two grid lines is not pushed to either side by a rounding error. */
function canvasScale(ed: EditorInstance, W: number, H: number): number {
	const availW = Math.max(280, Math.min(560, ed.win.innerWidth - 260));
	const availH = Math.max(220, Math.min(420, ed.win.innerHeight - 330));
	return Math.max(0.25, Math.floor(Math.min(availW / W, availH / H, 4) * 16) / 16);
}

function panelUi(ed: EditorInstance): GeomUi {
	const have = geomUis.get(ed);
	if (have) return have;
	const ui = buildGeomPanel(ed);
	attachGeomInput(ed, ui);
	wireButtons(ed, ui);
	return ui;
}

/** Opens the editor on `el`. `fresh` starts on an empty canvas (a shape just inserted). Resolves when it
 *  is open, or when the person refused the arc warning. */
export async function openGeomEditor(ed: EditorInstance, el: PageElement, fresh = false): Promise<void> {
	if (!isCust(el)) return;
	const r = fresh ? { subs: [], lossy: false } : pointsToSubs(scaledPoints(el));
	if (r.lossy && !(await ask(ed, ed.t("這個圖形含圓弧段。編輯器會把圓弧折成貝茲曲線（外觀幾乎相同，但按下「確定」後就換不回圓弧了）。要繼續嗎？")))) return;
	/* The question may have been answered after the slide sorter was opened: the shape cannot be seen then. */
	if (ed.isDestroyed() || sorterOpen(ed)) return;
	const ui = panelUi(ed);
	const W = Math.max(1, Math.round(el.w));
	const H = Math.max(1, Math.round(el.h));
	const room = roomAround(W, H, r.subs);
	const S = canvasScale(ed, W + 2 * room[0], H + 2 * room[1]);
	const g: GeomSession = { id: el.id, subs: r.subs, cur: null, tool: r.subs.length ? "edit" : "pen", sel: null, W, H, size: [el.w, el.h], room, out: new Set(), S, undo: [], redo: [], drag: null, saving: false };
	ui.session = g;
	ui.svg.setAttribute("width", String(W * S + PAD * 2));
	ui.svg.setAttribute("height", String(H * S + PAD * 2));
	placeRoom(ui, g);
	ui.panel.hidden = false;
	syncSorterButton(ed);
	drawGeom(ed);
}

function wireButtons(ed: EditorInstance, ui: GeomUi): void {
	const act = (node: HTMLElement, fn: (g: GeomSession) => void): void => {
		ed.listen(node, "click", () => {
			const g = ui.session;
			if (!g) return;
			fn(g);
			if (ui.session) drawGeom(ed);
		});
	};
	const press = (role: string, fn: (g: GeomSession) => void): void => {
		const node = ui.panel.querySelector<HTMLElement>(`[data-role="${role}"]`);
		if (node) act(node, fn);
	};
	act(ui.pen, (g) => {
		g.tool = "pen";
		g.sel = null;
	});
	act(ui.edit, (g) => {
		g.tool = "edit";
		g.cur = null;
	});
	act(ui.undo, (g) => void stepHistory(g, true));
	act(ui.redo, (g) => void stepHistory(g, false));
	press("geom-flip", (g) => {
		const si = g.sel ? g.sel[0] : g.cur ? g.subs.indexOf(g.cur) : g.subs.length - 1;
		const sub = g.subs[si];
		if (!sub) return;
		pushStep(g);
		flipSub(sub);
		if (g.sel?.[0] === si) g.sel = null;
	});
	press("geom-clear", (g) => {
		if (!g.subs.length) return;
		pushStep(g);
		g.subs = [];
		g.cur = null;
		g.sel = null;
	});
	press("geom-ok", () => void saveGeom(ed));
	press("geom-cancel", () => closeGeom(ed));
	press("geom-close", () => closeGeom(ed));
	ed.listen(ui.snap, "change", () => drawGeom(ed));
	ed.listen(ui.grid, "change", () => drawGeom(ed));
}

/** What a key does while the editor is open; false when the key is not the editor's. Keys typed into
 *  the snap box or the grid menu are theirs, except Escape. */
export function geomKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	const g = geomSession(ed);
	if (!g) return false;
	const a = ed.viewDoc.activeElement;
	if (e.key !== "Escape" && a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return false;
	const use = (): true => {
		e.preventDefault();
		return true;
	};
	if (e.key === "Escape" || e.key === "Enter") {
		if (g.cur) {
			g.cur = null;
			drawGeom(ed);
		} else if (e.key === "Escape") closeGeom(ed);
		else void saveGeom(ed);
		return use();
	}
	if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
		stepHistory(g, !e.shiftKey);
		drawGeom(ed);
		return use();
	}
	if (e.key !== "Delete" && e.key !== "Backspace") return false;
	if (g.tool === "pen" && g.cur?.nodes.length) {
		pushStep(g);
		g.cur.nodes.pop();
		if (!g.cur.nodes.length) {
			g.subs.splice(g.subs.indexOf(g.cur), 1);
			g.cur = null;
		}
	} else if (g.sel) {
		pushStep(g);
		removeNode(g.subs, g.sel[0], g.sel[1]);
		g.sel = null;
	}
	drawGeom(ed);
	return use();
}
