/* Editing aids drawn above the slide, in the overlay layer next to the renderer's host: the
 * selection box with its handles, and the marquee. Positions are in slide pixels; the overlay sits
 * at the slide's top-left corner and is scaled with it. Box and handle geometry copies the reference
 * implementation's stylesheet (editor.css), because the comparison measures the box's outer edge and
 * every handle's centre. */
import { adjDotPoints } from "../core/model/handle-drag";
import { BOX_DIRS, groupBBox, handleSpec, type Box } from "../core/model/selection";
import { lineEnds } from "../core/model/shapes";
import { isTableEl } from "../core/model/table-structure";
import type { PageElement } from "../core/model/types";
import { cropId, drawCrop } from "./crop";
import { drawDeckAids } from "./deck-aids";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { closeStaleMenu } from "./menu-box";
import { drawCellSelection } from "./table-cells";
import { drawTableGrips } from "./table-grips";

const MULTI_CLASS = "dje-multisel";

function handle(doc: Document, attrs: Record<string, string>, cls = "dje-rh"): HTMLElement {
	return h(doc, "div", { cls, role: "handle", attrs });
}

function place(node: HTMLElement, b: Box): void {
	node.style.left = `${b.x}px`;
	node.style.top = `${b.y}px`;
	node.style.width = `${b.w}px`;
	node.style.height = `${b.h}px`;
}

function singleBox(ed: EditorInstance, box: HTMLElement, el: PageElement, line: boolean): void {
	const { w, h: ht } = ed.sizeOf(el);
	place(box, { x: Number(el.x), y: Number(el.y), w, h: ht });
	const rot = "rot" in el ? Number(el.rot) : 0;
	/* The box turns with a rotated element (around its centre, like the element); lines are never rotated. */
	box.style.transform = rot && !line ? `rotate(${rot}deg)` : "";
	if (line) {
		const ends = lineEnds({ w, h: ht, flipH: "flipH" in el && !!el.flipH, flipV: "flipV" in el && !!el.flipV });
		for (const [x, y, end] of [[ends.x1, ends.y1, "1"], [ends.x2, ends.y2, "2"]] as const) {
			const n = handle(ed.doc, { "data-end": end }, "dje-lh");
			n.style.left = `${x}px`;
			n.style.top = `${y}px`;
			box.appendChild(n);
		}
	}
	/* The yellow dots of a shape (mirrored with its flips) or the bend of an elbow line. */
	if (el.type === "shape") {
		const tip = ed.t(line ? "拖曳調整折點（同 PPT 黃點）" : "拖曳調整形狀（同 PPT 黃點）");
		adjDotPoints(el as unknown as Record<string, unknown>, { w, h: ht }, line).forEach((p, i) => {
			const dot = h(ed.doc, "div", { cls: "dje-ah", role: "adj-handle", attrs: { "data-index": String(i), title: tip } });
			dot.style.left = `${p.x}px`;
			dot.style.top = `${p.y}px`;
			box.appendChild(dot);
		});
	}
	if (isTableEl(el)) {
		drawTableGrips(ed, box, el);
		drawCellSelection(ed, box, el);
	}
}

/** Redraws the selection box for the instance's current selection. */
export function drawSelection(ed: EditorInstance): void {
	const overlay = ed.layout.overlay;
	closeStaleMenu(ed);
	drawDeckAids(ed);
	drawCrop(ed);
	for (const n of Array.from(ed.layout.host.querySelectorAll(`.${MULTI_CLASS}`))) n.classList.remove(MULTI_CLASS);
	overlay.querySelector('[data-role="selection-box"]')?.remove();
	const sel = ed.selected();
	const spec = handleSpec(sel);
	const first = sel[0];
	if (!spec || !first) return;
	const box = h(ed.doc, "div", { cls: `dje-selbox dje-selbox-${spec.kind}`, role: "selection-box" });
	if (spec.kind === "group") {
		place(box, groupBBox(sel, ed.sizeOf));
		for (const el of sel) ed.boxOf(el.id)?.classList.add(MULTI_CLASS);
	} else {
		singleBox(ed, box, first, spec.kind === "line");
	}
	/* A picture is resized by its corners, for its ratio; the frame it is cropped with has sides to pull as well (K79). */
	const dirs = sel.length === 1 && cropId(ed) === first.id ? BOX_DIRS : spec.dirs;
	for (const dir of dirs) box.appendChild(handle(ed.doc, spec.kind === "group" ? { "data-dir": dir, "data-group": "1" } : { "data-dir": dir }));
	overlay.appendChild(box);
}

/** Shows the marquee rectangle, or removes it when `rect` is null. */
export function drawMarquee(ed: EditorInstance, rect: Box | null): void {
	let m = ed.layout.overlay.querySelector<HTMLElement>(".dje-marquee");
	if (!rect) {
		m?.remove();
		return;
	}
	if (!m) {
		m = h(ed.doc, "div", { cls: "dje-marquee" });
		ed.layout.overlay.appendChild(m);
	}
	place(m, rect);
}
