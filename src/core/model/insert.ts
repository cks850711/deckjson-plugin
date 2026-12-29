/* What the toolbar and the shape gallery insert, and duplicating and removing elements. The
 * defaults (sizes, positions, placeholder content) match the reference implementation exactly:
 * an inserted element is written into the deck as it is, not normalized. */
import { pastedCopies } from "./clipboard";
import { presetPaths } from "./geom";
import { LINE_KINDS, SHAPE_CATS, SHAPES } from "./shapes";
import { defCell } from "./table";
import { mkParas } from "./text";
import type { PageElement, PathPoint } from "./types";
import { own, randomId, type Rec } from "./util";

/** Looks up a source (Chinese) string in the interface language. */
export type Translate = (key: string, ...args: readonly (string | number)[]) => string;

const asElement = (el: Rec): PageElement => el as unknown as PageElement;

export function newTextBox(id: string, t: Translate): PageElement {
	return asElement({
		id, type: "text", x: 120, y: 120, w: 420, h: 60, valign: "top", fill: null, lineColor: null,
		paras: mkParas(t("雙擊編輯文字"), { sizePt: 18 }),
	});
}

export function newTable(id: string, t: Translate): PageElement {
	const cells = [0, 1, 2].map((r) =>
		[0, 1, 2].map((c) => {
			const cell = defCell();
			if (r === 0) Object.assign(cell, { bold: true, fill: "EEF2F8", align: "center", text: t("欄位{0}", c + 1) });
			return cell;
		}),
	);
	return asElement({ id, type: "table", x: 120, y: 200, colW: [140, 140, 140], rowH: [30, 28, 28], cells, border: { pt: 0.75, color: "999999" } });
}

export function newChart(id: string, t: Translate): PageElement {
	const option = {
		grid: { left: 44, right: 16, top: 30, bottom: 30 },
		xAxis: { type: "category", data: [t("一月"), t("二月"), t("三月"), t("四月")] },
		yAxis: { type: "value" },
		series: [{ type: "bar", data: [52, 88, 64, 120], itemStyle: { color: "#4D9DE0" } }],
	};
	return asElement({ id, type: "chart", x: 640, y: 180, w: 480, h: 320, option });
}

/** The starting outline of a new custom geometry: a straight edge, a curve and a closing edge. The shape
 *  editor opens on an empty canvas; cancelling it keeps this sample. Written as the reference does
 *  (no `moveTo` on the first point, `moveTo: false` on the second): an inserted element is not normalized. */
export function custSample(w: number, h: number): PathPoint[] {
	return [
		{ x: 0, y: h },
		{ x: w * 0.28, y: h * 0.15, moveTo: false },
		{ x: w * 0.62, y: h * 0.42, curve: { type: "quadratic", x1: w * 0.45, y1: 0 } },
		{ x: w, y: 0 },
		{ x: w, y: h },
		{ close: true },
	];
}

/** A shape from the gallery (a line kind or a preset, or a custom geometry with its sample outline) at its
 *  default place and size; null when `key` is none of them. */
export function newShape(id: string, key: string): PageElement | null {
	const line = own(LINE_KINDS, key);
	if (line) {
		const elbow = line.pptx === "bentConnector3";
		return asElement({ id, type: "shape", shape: key, x: 220, y: 300, w: 260, h: elbow ? 120 : 0, flipH: false, flipV: false, lineColor: "333333", linePt: 1.5 });
	}
	const info = own(SHAPES, key);
	if (!info) return null;
	if (key === "custGeom") {
		const [w, h] = info.size;
		return asElement({ id, type: "shape", shape: key, x: 220, y: 240, w, h, fill: "4D9DE0", lineColor: null, linePt: 1, paras: null, valign: "middle", pathW: w, pathH: h, points: custSample(w, h) });
	}
	/* Presets with unfilled sub-paths (chartPlus, cornerTabs, ...) are drawn by their outline alone,
	   so they come with one. */
	const strokeOnly = presetPaths(key, 100, 100).some((p) => p.fill === "none");
	return asElement({
		id, type: "shape", shape: key, x: 220, y: 240, w: info.size[0], h: info.size[1], fill: "4D9DE0",
		lineColor: strokeOnly ? "2E6DA4" : null, linePt: 1, paras: null, valign: "middle",
	});
}

export interface GalleryCategory {
	/** Category code, see SHAPE_CATS. */
	code: string;
	keys: string[];
}

/** What the gallery shows: the line kinds first, then the preset shapes by category. */
export function galleryShapes(): { lines: string[]; categories: GalleryCategory[] } {
	const keys = Object.keys(SHAPES).filter((k) => k !== "custGeom");
	return {
		lines: Object.keys(LINE_KINDS),
		categories: SHAPE_CATS.map((code) => ({ code, keys: keys.filter((k) => SHAPES[k]?.cat === code) })),
	};
}

/** Copies of `els`, each with a new id and 16 px down and to the right of its original. Copies of a group's members
 *  are a new group, as when they are pasted; in the reference they join the group they were copied from (K99). */
export function duplicateElements(els: readonly PageElement[], makeId: () => string): PageElement[] {
	return pastedCopies(els, 16, { newId: makeId, newGroupId: () => randomId("g") });
}

/** Takes the elements with these ids out of `list`, in place. */
export function removeElements(list: PageElement[], ids: readonly string[]): void {
	const gone = new Set(ids);
	for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i]?.id ?? "")) list.splice(i, 1);
}
