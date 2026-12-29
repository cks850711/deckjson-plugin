/* The shape editor's panel (K32): a small floating window over the editor, with no dark layer, so the
 * properties panel and the slide stay usable while it is open. This file builds it and draws the canvas
 * inside it: the grid, the dashed path box (path coordinate 0,0 is the box's top left) with room around it that
 * points can be dragged into (K97; it lies outside the svg's own box, in the padding of its wrapper), the shape, the
 * hit areas of the segments, the handles of the selected anchor, the anchors (circles for smooth
 * anchors, squares for corners, yellow for the start of the path being drawn) and the pen's rubber
 * band. The canvas is drawn again in full after every change; a path has at most 400 points. */
import { N3 } from "../core/model/geom";
import { segData, subsData } from "../core/model/geom-ops";
import type { GNode } from "../core/model/geom-nodes";
import { h, setSign } from "./dom";
import { geomUis, type GeomSession, type GeomUi } from "./geom-state";
import type { EditorInstance } from "./instance";

const SVG_NS = "http://www.w3.org/2000/svg";
/** The margin around the path box inside the canvas, in screen pixels. */
export const PAD = 16;

function mk(doc: Document, tag: string, attrs: Record<string, string | number>, title?: string): SVGElement {
	const el = doc.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
	if (title) el.appendChild(doc.createElementNS(SVG_NS, "title")).textContent = title;
	return el;
}

/** Makes the wrapper wide enough for the room around the frame, in whole pixels so that the frame starts on one. */
export function placeRoom(ui: GeomUi, g: GeomSession): void {
	const wrap = ui.svg.parentElement;
	wrap?.style.setProperty("--dje-room-x", `${String(Math.ceil(g.room[0] * g.S))}px`);
	wrap?.style.setProperty("--dje-room-y", `${String(Math.ceil(g.room[1] * g.S))}px`);
}

/** The grid step in path units. */
export const gridStepOf = (ui: GeomUi): number => Math.max(1, Number(ui.grid.value) || 10);

function drawGridAndFrame(doc: Document, svg: SVGElement, g: GeomSession, step: number): void {
	const gl: string[] = [];
	const [rx, ry] = g.room;
	const at = (v: number): string => String(N3(PAD + v * g.S));
	const first = (room: number): number => Math.ceil(-room / step) * step;
	for (let x = first(rx); x <= g.W + rx + 1e-6; x += step) gl.push(`M${at(x)},${at(-ry)}V${at(g.H + ry)}`);
	for (let y = first(ry); y <= g.H + ry + 1e-6; y += step) gl.push(`M${at(-rx)},${at(y)}H${at(g.W + rx)}`);
	svg.appendChild(mk(doc, "rect", { x: PAD - rx * g.S, y: PAD - ry * g.S, width: (g.W + 2 * rx) * g.S, height: (g.H + 2 * ry) * g.S, class: "dje-geom-room", "data-role": "geom-room" }));
	svg.appendChild(mk(doc, "path", { d: gl.join(""), class: "dje-geom-grid", fill: "none" }));
	svg.appendChild(mk(doc, "rect", { x: PAD, y: PAD, width: g.W * g.S, height: g.H * g.S, class: "dje-geom-frame", "data-role": "geom-frame", fill: "none" }));
}

function drawSegments(ed: EditorInstance, svg: SVGElement, g: GeomSession, X: (v: number) => number): void {
	g.subs.forEach((s, si) => {
		const n = s.nodes;
		const last = s.closed ? n.length - 1 : n.length - 2;
		for (let i = 0; i <= last; i++) {
			const a = n[i];
			const b = n[(i + 1) % n.length];
			if (!a || !b) continue;
			svg.appendChild(mk(ed.doc, "path", { class: "dje-geom-seg", "data-role": "geom-segment", "data-si": si, "data-ni": i, d: `M${String(N3(X(a.x)))},${String(N3(X(a.y)))}${segData(a, b, X, X)}` }, ed.t("點一下在此插入節點")));
		}
	});
}

function drawHandles(ed: EditorInstance, svg: SVGElement, g: GeomSession, X: (v: number) => number): void {
	if (g.tool !== "edit" || !g.sel) return;
	const nd = g.subs[g.sel[0]]?.nodes[g.sel[1]];
	if (!nd) return;
	for (const side of ["hIn", "hOut"] as const) {
		const hd = nd[side];
		if (!hd) continue;
		svg.appendChild(mk(ed.doc, "line", { class: "dje-geom-stem", x1: X(nd.x), y1: X(nd.y), x2: X(hd[0]), y2: X(hd[1]) }));
		svg.appendChild(mk(ed.doc, "circle", { class: "dje-geom-handle", "data-role": "geom-handle", "data-side": side, "data-si": g.sel[0], "data-ni": g.sel[1], cx: X(hd[0]), cy: X(hd[1]), r: 4.5 }, ed.t("拖曳調整曲度（按住 Alt 拖＝兩側拆開）")));
	}
}

function anchorNode(ed: EditorInstance, g: GeomSession, nd: GNode, si: number, ni: number, X: (v: number) => number): SVGElement {
	const s = g.subs[si];
	const smooth = !!(nd.hIn || nd.hOut);
	const on = !!g.sel && g.sel[0] === si && g.sel[1] === ni;
	const first = g.tool === "pen" && s === g.cur && ni === 0 && (s?.nodes.length ?? 0) > 1;
	const attrs = { class: `dje-geom-anchor${on ? " dje-on" : ""}${first ? " dje-first" : ""}`, "data-role": "geom-anchor", "data-kind": smooth ? "smooth" : "corner", "data-si": si, "data-ni": ni, ...(on ? { "data-selected": "true" } : {}), ...(first ? { "data-first": "true" } : {}) };
	const tip = g.tool === "pen" ? (first ? ed.t("點一下閉合這條路徑") : "") : ed.t("拖曳移動；雙擊切換直線／曲線；Delete 刪除");
	return smooth ? mk(ed.doc, "circle", { ...attrs, cx: X(nd.x), cy: X(nd.y), r: 4.5 }, tip) : mk(ed.doc, "rect", { ...attrs, x: X(nd.x) - 4, y: X(nd.y) - 4, width: 8, height: 8 }, tip);
}

/** Draws the canvas and the status line from the session. */
export function drawGeom(ed: EditorInstance): void {
	const ui = geomUis.get(ed);
	const g = ui?.session;
	if (!ui || !g) return;
	const svg = ui.svg;
	const X = (v: number): number => PAD + v * g.S;
	svg.replaceChildren();
	svg.classList.toggle("dje-geom-editmode", g.tool === "edit");
	drawGridAndFrame(ed.doc, svg, g, gridStepOf(ui));
	const d = subsData(g.subs, X, X);
	if (d) svg.appendChild(mk(ed.doc, "path", { d, class: "dje-geom-shape", "fill-rule": "evenodd", "pointer-events": "none" }));
	if (g.tool === "edit") drawSegments(ed, svg, g, X);
	drawHandles(ed, svg, g, X);
	g.subs.forEach((s, si) => s.nodes.forEach((nd, ni) => svg.appendChild(anchorNode(ed, g, nd, si, ni, X))));
	ui.rubber = null;
	if (g.tool === "pen" && g.cur?.nodes.length) {
		ui.rubber = mk(ed.doc, "path", { d: "", class: "dje-geom-rubber", fill: "none" }) as SVGPathElement;
		svg.appendChild(ui.rubber);
	}
	const points = g.subs.reduce((a, s) => a + s.nodes.length, 0);
	ui.info.textContent = ed.t("{0} 點 · {1} 條子路徑 · 座標空間 {2}", points, g.subs.length, `${String(g.W)}×${String(g.H)}`);
	for (const b of [ui.pen, ui.edit]) {
		const on = b.dataset.tool === g.tool;
		b.classList.toggle("dje-on", on);
		if (on) b.dataset.on = "true";
		else delete b.dataset.on;
	}
}

function btn(ed: EditorInstance, role: string, text: string, title: string, extra: Record<string, string> = {}): HTMLButtonElement {
	return h(ed.doc, "button", { cls: "dje-geom-btn", role, text, attrs: { type: "button", title, ...extra } });
}

/** Builds the panel once (hidden) and registers it. Listeners on the canvas are added by geom-input.ts. */
export function buildGeomPanel(ed: EditorInstance): GeomUi {
	const doc = ed.doc;
	const t = ed.t;
	const close = btn(ed, "geom-close", "×", t("關閉"));
	setSign(doc, close, "×");
	const head = h(doc, "div", { cls: "dje-geom-head" }, [h(doc, "b", { text: t("圖形編輯器") }), close]);
	const pen = btn(ed, "geom-tool", t("鋼筆"), t("鋼筆"), { "data-tool": "pen" });
	const edit = btn(ed, "geom-tool", t("編輯點"), t("編輯點"), { "data-tool": "edit" });
	const undo = btn(ed, "geom-undo", "↶", t("復原（Cmd/Ctrl+Z）"));
	const redo = btn(ed, "geom-redo", "↷", t("重做（Cmd/Ctrl+Shift+Z）"));
	setSign(doc, undo, "↶");
	setSign(doc, redo, "↷");
	const flip = btn(ed, "geom-flip", t("反轉方向"), t("反轉選取子路徑的繞行方向（挖洞用）"));
	const clear = btn(ed, "geom-clear", t("清空"), t("清空所有點"));
	const snap = h(doc, "input", { role: "geom-snap", attrs: { type: "checkbox" } });
	snap.checked = true;
	const grid = h(doc, "select", { cls: "dje-geom-grid-select", role: "geom-grid", attrs: { title: t("格線間距（路徑座標單位）") } }, ["5", "10", "20", "25"].map((v) => h(doc, "option", { text: v, attrs: { value: v } })));
	grid.value = "10";
	const info = h(doc, "span", { cls: "dje-geom-info", role: "geom-info" });
	const sep = (): HTMLElement => h(doc, "span", { cls: "dje-geom-sep", text: "｜" });
	const bar = h(doc, "div", { cls: "dje-geom-bar" }, [pen, edit, sep(), undo, redo, flip, clear, sep(), h(doc, "label", { cls: "dje-geom-check" }, [snap, doc.createTextNode(t("吸附格線"))]), grid, info]);
	const svg = doc.createElementNS(SVG_NS, "svg");
	svg.classList.add("dje-geom-canvas");
	const wrap = h(doc, "div", { cls: "dje-geom-wrap" }, [svg]);
	const cancel = btn(ed, "geom-cancel", t("取消"), t("取消"));
	const ok = btn(ed, "geom-ok", t("確定"), t("確定"));
	ok.classList.add("dje-geom-primary");
	const note = h(doc, "div", { cls: "dje-geom-note", text: t("鋼筆：點一下＝角點，按住拖曳＝平滑點；點回黃色起點閉合；Esc 或 Enter 結束這條路徑，之後再點是新的子路徑（畫在外圈裡就是洞）。編輯點：拖錨點或控制柄（按住 Alt 拖＝兩側拆開），點線段插入節點，雙擊錨點切換直線／曲線，Delete 刪除。點可以放到虛線框外，按「確定」後形狀的外框會跟著變大。") });
	const panel = h(doc, "div", { cls: "dje-geom", role: "geom-panel", attrs: { hidden: "" } }, [head, bar, wrap, note, h(doc, "div", { cls: "dje-geom-foot" }, [cancel, ok])]);
	ed.root.appendChild(panel);
	const ui: GeomUi = { panel, svg: svg, pen, edit, undo, redo, snap, grid, info, rubber: null, last: { t: 0, x: 0, y: 0, target: "" }, handled: -1e9, session: null };
	geomUis.set(ed, ui);
	return ui;
}
