/* Moves and sizes the drawn boxes of some elements to their model's x, y, w and h without drawing the page again
 * (a table is as wide as its columns and as high as its rows, so it keeps its size). */
import type { PageElement } from "../core/model/types";
import type { EditorInstance } from "./instance";

export function placeBoxes(ed: EditorInstance, els: readonly PageElement[]): void {
	for (const e of els) {
		const box = ed.boxOf(e.id);
		if (!box) continue;
		box.style.left = `${String(e.x)}px`;
		box.style.top = `${String(e.y)}px`;
		if (e.type === "table" || !Number.isFinite(Number(e.w)) || !Number.isFinite(Number(e.h))) continue;
		box.style.width = `${String(e.w)}px`;
		box.style.height = `${String(e.h)}px`;
	}
}
