/* The grid of the canvas (K30): the buttons in the floating bar, the layer of lines over the slide, and
 * the state both and the settings panel (grid-pop.ts) work on.
 *
 * The grid is a view setting, not part of the deck: it takes no undo step and is never written to the
 * file. It does not live only in this editor either: the editor starts from `settings.grid` and tells
 * the shell about every change through `services.saveGrid`, and the shell decides where to keep it.
 * Snapping uses the grid through the guides (pointer.ts `snapGuides`), so a guide always wins over a
 * grid line (core/model/snap.ts). */
import { gridPaths, gridStep, normGrid, type GridSettings, type GridUnit } from "../core/model/grid";
import { h } from "./dom";
import { attachGridPop, syncGridPop } from "./grid-pop";
import type { EditorInstance } from "./instance";

const SVG_NS = "http://www.w3.org/2000/svg";

/** How the three kinds of line look: width, dash, opacity. */
const LOOK: readonly (readonly [string, string, string])[] = [
	[".5", "2 3", ".6"],
	[".5", "", ".85"],
	["1.1", "", "1"],
];

/** What the grid keeps between draws. Lives on the editor instance. */
export interface GridState {
	/** The settings; the debug state shows a copy. */
	settings: GridSettings;
	/** The unit the size is written in in the panel: how it is shown, not part of the settings. */
	unit: GridUnit;
	pop: HTMLElement | null;
	/** The palette is open in the panel. */
	palette: boolean;
	layer: SVGElement | null;
}

export const newGridState = (stored: unknown): GridState => ({ settings: normGrid(stored), unit: "mm", pop: null, palette: false, layer: null });

/** The distance snapping uses (0 for no grid): see core/model/grid.ts. */
export const gridStepOf = (ed: EditorInstance): number => gridStep(ed.gridState.settings);

/** Draws the lines over the slide, or takes the layer away while the grid is off. Called for every draw of
 *  the page, since the slide may have changed size. */
export function drawGrid(ed: EditorInstance): void {
	const st = ed.gridState;
	const g = st.settings;
	if (!g.on) {
		st.layer?.remove();
		st.layer = null;
		return;
	}
	const { w, h: height } = ed.deck.stage;
	if (!st.layer) {
		const svg = ed.doc.createElementNS(SVG_NS, "svg");
		svg.setAttribute("class", "dje-grid-layer");
		svg.dataset.role = "grid-layer";
		svg.setAttribute("aria-hidden", "true");
		for (let i = 0; i < LOOK.length; i++) svg.appendChild(ed.doc.createElementNS(SVG_NS, "path"));
		st.layer = svg;
	}
	const svg = st.layer;
	svg.setAttribute("width", String(w));
	svg.setAttribute("height", String(height));
	svg.setAttribute("viewBox", `0 0 ${String(w)} ${String(height)}`);
	const paths = Array.from(svg.querySelectorAll("path"));
	gridPaths(w, height, g).forEach((d, i) => {
		const [width, dash, opacity] = LOOK[i] ?? LOOK[0] ?? [".5", "", "1"];
		const p = paths[i];
		if (!p) return;
		p.setAttribute("d", d);
		p.setAttribute("fill", "none");
		p.setAttribute("stroke", `#${g.color}`);
		p.setAttribute("stroke-width", width);
		if (dash) p.setAttribute("stroke-dasharray", dash);
		else p.removeAttribute("stroke-dasharray");
		p.setAttribute("opacity", opacity);
		/* The slide is scaled by the zoom: without this a thin line would vanish at a small zoom. */
		p.setAttribute("vector-effect", "non-scaling-stroke");
	});
	/* Over the slide, under the editing aids. */
	if (svg.parentNode !== ed.layout.slide || svg.nextSibling !== ed.layout.overlay) ed.layout.slide.insertBefore(svg, ed.layout.overlay);
}

const flag = (node: HTMLElement | null, on: boolean): void => {
	if (!node) return;
	if (on) node.dataset.on = "true";
	else delete node.dataset.on;
	node.classList.toggle("dje-on", on);
};

const barNode = (ed: EditorInstance, role: string): HTMLButtonElement | null => ed.layout.viewbar.querySelector<HTMLButtonElement>(`[data-role="${role}"]`);

/** The bar's buttons for the settings: the grid button is lit while the grid is drawn, the snap button
 *  while it is drawn and snapping is on, and the snap button is disabled without a grid (a snap to lines
 *  that cannot be seen would only feel broken). */
export function syncGridBar(ed: EditorInstance): void {
	const g = ed.gridState.settings;
	flag(barNode(ed, "grid-toggle"), g.on);
	const snap = barNode(ed, "grid-snap-toggle");
	flag(snap, g.on && g.snap);
	if (snap) snap.disabled = !g.on;
	flag(barNode(ed, "grid-more"), !!ed.gridState.pop && !ed.gridState.pop.hidden);
}

/** Changes the settings: draws the lines, brings the buttons and the panel up to date and tells the shell
 *  to keep them. Not an undo step. */
export function setGrid(ed: EditorInstance, patch: Partial<GridSettings>): void {
	const st = ed.gridState;
	Object.assign(st.settings, patch);
	ed.services.saveGrid?.({ ...st.settings });
	drawGrid(ed);
	syncGridBar(ed);
	syncGridPop(ed);
}

/** The settings as the debug state shows them. */
export const gridSnapshot = (ed: EditorInstance): GridSettings => ({ ...ed.gridState.settings });

function barButton(ed: EditorInstance, role: string, text: string, title: string): HTMLButtonElement {
	const label = ed.t(title);
	return h(ed.doc, "button", { cls: "dje-vb", role, text: ed.t(text), attrs: { type: "button", title: label, "aria-label": label } });
}

/** Builds the grid buttons into the floating bar and the settings panel over it. */
export function attachGrid(ed: EditorInstance): void {
	const toggle = barButton(ed, "grid-toggle", "格線", "顯示／隱藏格線（製圖式：一格虛線、每 5 格細線、每 10 格粗線，原點在左上角）");
	const more = barButton(ed, "grid-more", "▾", "格線設定：格距、細線／粗線間隔、顏色");
	const snap = barButton(ed, "grid-snap-toggle", "吸附", "吸附格線：移動時吸左緣與上緣，拖白點縮放時四邊都吸");
	ed.layout.viewbar.append(toggle, more, snap);
	ed.listen(toggle, "click", () => setGrid(ed, { on: !ed.gridState.settings.on }));
	ed.listen(snap, "click", () => {
		if (!snap.disabled) setGrid(ed, { snap: !ed.gridState.settings.snap });
	});
	attachGridPop(ed, more, { apply: (patch) => setGrid(ed, patch), toggled: () => syncGridBar(ed) });
	syncGridBar(ed);
}
