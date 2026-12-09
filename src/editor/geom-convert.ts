/* "Convert to editable points" (K33): a built-in shape becomes a custom geometry of the same look and
 * the shape editor opens on it. The person is warned first, because it cannot be undone from inside
 * the editor: the yellow handles go, there is no way back to the built-in kind (the slide's undo still
 * is), parts that had their own fill or outline end up with one, and the fill rule changes (a custom
 * geometry is filled even-odd, a built-in shape non-zero), which hollows out nine of the built-in
 * paths. Arcs are folded into curves when the editor opens, which asks once more. The slide's undo
 * gets one step for the conversion; refusing any question leaves what has been done as it is. */
import { presetPoints } from "../core/model/adjust";
import { shapePaths } from "../core/model/geom";
import { normPoints } from "../core/model/normalize-media";
import { adjVals } from "../core/model/shapes";
import type { PageElement, ShapeElement } from "../core/model/types";
import { ask, openGeomEditor } from "./geom-session";
import type { EditorInstance } from "./instance";
import { shapeName } from "./shape-names";

const SVG_NS = "http://www.w3.org/2000/svg";
/** How many sample points per side the fill rules are compared on. */
const GRID = 48;

/** Whether the element is a shape of the deck format (a foreign element can carry the same type word). */
export const isShape = (e: PageElement | undefined): e is ShapeElement => e?.type === "shape" && typeof e.shape === "string";

type Probe = { setAttribute(k: string, v: string): void; isPointInFill?: (p: { x: number; y: number }) => boolean };

/** Whether the shape looks different when its sub-paths are filled even-odd instead of non-zero. Measured
 *  with the browser's own hit test on an off-screen svg; where there is none the answer is no. */
function ruleChangesLook(ed: EditorInstance, el: ShapeElement): boolean {
	const withFill = shapePaths(el).filter((sp) => sp.d && sp.fill !== "none" && (sp.d.match(/M/g) ?? []).length > 1);
	if (!withFill.length) return false;
	const svg = ed.doc.createElementNS(SVG_NS, "svg");
	svg.setAttribute("class", "dje-ghost-svg");
	const a = ed.doc.createElementNS(SVG_NS, "path") as unknown as Probe & Element;
	const b = ed.doc.createElementNS(SVG_NS, "path") as unknown as Probe & Element;
	a.setAttribute("fill-rule", "nonzero");
	b.setAttribute("fill-rule", "evenodd");
	svg.append(a, b);
	ed.root.appendChild(svg);
	const W = Math.max(1, el.w);
	const H = Math.max(1, el.h);
	try {
		for (const sp of withFill) {
			a.setAttribute("d", sp.d);
			b.setAttribute("d", sp.d);
			for (let i = 1; i < GRID; i++) {
				for (let j = 1; j < GRID; j++) {
					const p = { x: (W * i) / GRID, y: (H * j) / GRID };
					if (a.isPointInFill?.(p) !== b.isPointInFill?.(p)) return true;
				}
			}
		}
		return false;
	} catch {
		return false;
	} finally {
		svg.remove();
	}
}

function question(ed: EditorInstance, el: ShapeElement, mixed: boolean): string {
	const lines = [
		ed.t("把「{0}」轉成自訂幾何後：", shapeName(ed.t, ed.lang, el.shape)),
		ed.t("• 黃色調整點會消失（自訂幾何在 PowerPoint 內沒有黃點）"),
		ed.t("• 換不回內建形狀（同 PowerPoint 的「編輯端點」，單向）"),
	];
	if (mixed) lines.push(ed.t("• 這個形狀的各部分原本填色／外框設定不同，轉換後會變成同一種填色（外觀會變）"));
	if (ruleChangesLook(ed, el)) lines.push(ed.t("• 這個形狀轉換後中間會多出鏤空（內建形狀與自訂幾何的填充規則不同，PowerPoint 上也會是鏤空的）"));
	return [...lines, "", ed.t("要繼續嗎？")].join("\n");
}

/** Converts the built-in shape `el` and opens the shape editor on it. */
export async function convertToCust(ed: EditorInstance, el: ShapeElement): Promise<void> {
	const r = presetPoints(el.shape, el.w, el.h, adjVals(el));
	if (!r || !r.points.length) {
		ed.services.notify?.(ed.t("這個形狀沒有可轉換的幾何定義。"));
		return;
	}
	const id = el.id;
	if (!(await ask(ed, question(ed, el, r.mixed))) || ed.isDestroyed()) return;
	/* The shape is found again: the question took time and the deck may have moved on. */
	const now = ed.elements().find((e) => e.id === id);
	if (!isShape(now) || now.shape === "custGeom") return;
	ed.commitUndo();
	now.shape = "custGeom";
	now.pathW = Math.max(1, Math.round(now.w));
	now.pathH = Math.max(1, Math.round(now.h));
	now.points = normPoints(r.points, now.pathW, now.pathH) as unknown as ShapeElement["points"];
	delete now.adjs;
	await ed.render();
	await openGeomEditor(ed, now);
}
