/* The geometry rows of a shape's content tab that reach the shape editor (K32): "Open shape editor" for a
 * custom geometry, "Convert to editable points" for a built-in shape (a line, a text box and a
 * selection of several have neither). The conversion itself is in geom-convert.ts (K33). */
import { PRESET_GEOM } from "../core/model/preset-geom";
import { isLineEl } from "../core/model/shapes";
import type { ShapeElement } from "../core/model/types";
import { own } from "../core/model/util";
import type { EditorInstance } from "./instance";
import { convertToCust, isShape } from "./geom-convert";
import { openGeomEditor } from "./geom-session";
import { row, button, type Builder } from "./props-widgets";
import { sub } from "./props-tabs";
import type { Editable } from "./text-edit";

const shapeOf = (el: Editable): ShapeElement | null => (el.type === "shape" ? (el as unknown as ShapeElement) : null);

/** Whether the panel's element is a custom geometry. */
export const isCustGeom = (el: Editable): boolean => shapeOf(el)?.shape === "custGeom";

function canConvert(el: Editable): boolean {
	const s = shapeOf(el);
	return !!s && s.shape !== "custGeom" && !isLineEl(el) && !!own(PRESET_GEOM, s.shape);
}

function buttonRows(b: Builder, el: Editable): HTMLElement[] {
	if (isCustGeom(el)) return [row(b, "自訂幾何", button(b, { role: "geom-open", title: "開啟圖形編輯器", text: b.ed.t("開啟圖形編輯器") }))];
	if (canConvert(el)) return [row(b, "編輯端點", button(b, { role: "geom-convert", title: "把這個內建形狀拆成端點後進圖形編輯器（同 PowerPoint 的「編輯端點」）。單向不可逆", text: b.ed.t("轉成可編輯端點") }))];
	return [];
}

/** The geometry section: the title, then the shape editor's button, then the yellow-dot sliders. `adj` is
 *  what adjRows made (its first row is the title when it has any). */
export function geometryRows(b: Builder, el: Editable, adj: HTMLElement[]): HTMLElement[] {
	const mine = buttonRows(b, el);
	if (!mine.length) return adj;
	return adj.length ? [adj[0] as HTMLElement, ...mine, ...adj.slice(1)] : [sub(b, "幾何"), ...mine];
}

/** What the shape editor's buttons in the panel do; false for any other role. */
export function geomPressed(ed: EditorInstance, role: string): boolean {
	if (role !== "geom-open" && role !== "geom-convert") return false;
	const el = ed.selected()[0];
	if (role === "geom-open" && el?.type === "shape" && el.shape === "custGeom") void openGeomEditor(ed, el);
	if (role === "geom-convert" && isShape(el) && canConvert(el)) void convertToCust(ed, el);
	return true;
}
