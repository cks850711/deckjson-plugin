/* Shared by the K20 editor tests: two tables and a text box, and a stand-in for what happy-dom lacks,
 * the hit test under the pointer and the boxes' screen rectangles (it has no layout). The slide sits
 * at the page origin at zoom 1, so client coordinates equal slide ones. */
import { afterEach } from "vitest";
import { mount, type EditorInstance } from "../../src/editor/index";
import { installFakeCanvas } from "../core/render-dom";
import { click, role, tick } from "./format-helpers";
import { press, tab } from "./text-panel-helpers";

installFakeCanvas();

export { role, tick, press, tab };

type Rec = Record<string, unknown>;
const cell = (text: string, extra: Rec = {}): Rec => ({ text, ...extra });

/** `ta` is a plain 4 x 4 table at (100, 40); `tm` is 4 rows x 5 columns at (100, 300) with four merged
 *  cells: M1 row 0 columns 0-1, M2 rows 1-2 columns 1-2, M3 column 3 rows 0-1, M4 row 2 columns 3-4. Every
 *  column is 100 wide and every row 40 tall. */
function mergedCells(): Rec[][] {
	const rows = [0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => cell(`${String(r)}${String(c)}`)));
	const set = (r: number, c: number, extra: Rec): void => void Object.assign(rows[r]?.[c] as Rec, extra);
	set(0, 0, { colspan: 2 });
	set(0, 1, { covered: true });
	set(1, 1, { colspan: 2, rowspan: 2 });
	for (const [r, c] of [[1, 2], [2, 1], [2, 2]] as const) set(r, c, { covered: true });
	set(0, 3, { rowspan: 2 });
	set(1, 3, { covered: true });
	set(2, 3, { colspan: 2 });
	set(2, 4, { covered: true });
	return rows;
}

export const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{
			id: "p1",
			elements: [
				{ id: "ta", type: "table", x: 100, y: 40, colW: [100, 100, 100, 100], rowH: [40, 40, 40, 40], cells: [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => cell(`${String(r)}${String(c)}`))) },
				{ id: "tm", type: "table", x: 100, y: 300, colW: [100, 100, 100, 100, 100], rowH: [40, 40, 40, 40], cells: mergedCells() },
				{ id: "t1", type: "text", x: 700, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ text: "Hello", sizePt: 18 }] }] },
			],
		},
	],
};

const opened: EditorInstance[] = [];
let restore: (() => void)[] = [];
export function cleanUp(): void {
	afterEach(() => {
		for (const ed of opened.splice(0)) ed.destroy();
		for (const r of restore.splice(0)) r();
		document.body.replaceChildren();
	});
}

const geometry = (ed: EditorInstance, id: string) => {
	const t = ed.elements().find((e) => e.id === id) as unknown as { x: number; y: number; colW: number[]; rowH: number[] } | undefined;
	if (!t) throw new Error(`no table ${id}`);
	return t;
};

/** The client position of a place in a cell: `at` is the relative position inside it (default the middle).
 *  A merged cell is taken as the whole block. */
export function cellPoint(ed: EditorInstance, id: string, r: number, c: number, at: [number, number] = [0.5, 0.5]): [number, number] {
	const g = geometry(ed, id);
	const el = ed.elements().find((e) => e.id === id) as unknown as { cells: { colspan?: number; rowspan?: number; covered?: boolean }[][] };
	let ar = r;
	let ac = c;
	/* A covered cell is part of the block of the cell that covers it. */
	outer: for (let i = 0; i < el.cells.length; i++) {
		for (let j = 0; j < (el.cells[i]?.length ?? 0); j++) {
			const x = el.cells[i]?.[j];
			if (!x || x.covered) continue;
			if (r >= i && r < i + (x.rowspan ?? 1) && c >= j && c < j + (x.colspan ?? 1)) {
				ar = i;
				ac = j;
				break outer;
			}
		}
	}
	const a = el.cells[ar]?.[ac];
	const w = g.colW.slice(ac, ac + (a?.colspan ?? 1)).reduce((s, v) => s + v, 0);
	const h = g.rowH.slice(ar, ar + (a?.rowspan ?? 1)).reduce((s, v) => s + v, 0);
	const left = g.x + g.colW.slice(0, ac).reduce((s, v) => s + v, 0);
	const top = g.y + g.rowH.slice(0, ar).reduce((s, v) => s + v, 0);
	return [left + w * at[0], top + h * at[1]];
}

/** Opens an editor on `d` (default: the deck above). */
export async function open(d: unknown = deck): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const ed = await mount(root, { deck: structuredClone(d), lang: "zh", idPrefix: "t", zoom: 1 });
	opened.push(ed);
	/* happy-dom has no layout: the table boxes get the rectangle their model gives, and the point under
	   the pointer is the td whose cell block holds it. */
	const proto = ed.win.HTMLElement.prototype;
	const rect = (proto as unknown as { getBoundingClientRect: (this: HTMLElement) => DOMRect }).getBoundingClientRect;
	Reflect.set(proto, "getBoundingClientRect", function (this: HTMLElement): DOMRect {
		const id = this.classList.contains("el") ? this.dataset.id : undefined;
		const t = id && ed.elements().find((e) => e.id === id && e.type === "table");
		if (!t) return rect.call(this);
		const g = geometry(ed, id);
		const w = g.colW.reduce((s, v) => s + v, 0);
		const h = g.rowH.reduce((s, v) => s + v, 0);
		return { left: g.x, top: g.y, right: g.x + w, bottom: g.y + h, width: w, height: h, x: g.x, y: g.y, toJSON: () => ({}) };
	});
	restore.push(() => void Reflect.set(proto, "getBoundingClientRect", rect));
	const doc = ed.doc as unknown as { elementsFromPoint?: (x: number, y: number) => Element[] };
	doc.elementsFromPoint = (x, y) => {
		for (const id of ed.elements().filter((e) => e.type === "table").map((e) => e.id)) {
			const g = geometry(ed, id);
			const w = g.colW.reduce((s, v) => s + v, 0);
			const h = g.rowH.reduce((s, v) => s + v, 0);
			if (x < g.x || y < g.y || x >= g.x + w || y >= g.y + h) continue;
			const tds = Array.from(root.querySelectorAll<HTMLTableCellElement>(`.el[data-id="${id}"] td[data-r]`));
			for (const td of tds) {
				const r = Number(td.dataset.r);
				const c = Number(td.dataset.c);
				const [x0, y0] = cellPoint(ed, id, r, c, [0, 0]);
				const [x1, y1] = cellPoint(ed, id, r, c, [1, 1]);
				if (x >= x0 && x < x1 && y >= y0 && y < y1) return [td];
			}
		}
		return [];
	};
	restore.push(() => void delete doc.elementsFromPoint);
	return { ed, root };
}

const ptr = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });
export const slideOf = (root: Element) => root.querySelector('[data-role="slide"]') as HTMLElement;
const boxOf = (root: Element, id: string) => Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id) as HTMLElement;

/** Presses at a client position, as the mouse does: the target is the element the pointer is over. */
export function down(root: Element, ed: EditorInstance, id: string, p: [number, number]): void {
	const doc = ed.doc as unknown as { elementsFromPoint: (x: number, y: number) => Element[] };
	const target = doc.elementsFromPoint(p[0], p[1])[0] ?? boxOf(root, id);
	/* Presses in a test come in a few milliseconds; none of them is meant as a double-click. */
	ed.lastPress = { id: null, t: 0, x: 0, y: 0 };
	target.dispatchEvent(ptr("pointerdown", p));
}

/** Presses on a cell, moves to another and lets go. */
export async function sweep(root: Element, ed: EditorInstance, id: string, a: [number, number], b: [number, number], atA?: [number, number], atB?: [number, number]): Promise<void> {
	const from = cellPoint(ed, id, a[0], a[1], atA);
	const to = cellPoint(ed, id, b[0], b[1], atB);
	down(root, ed, id, from);
	slideOf(root).dispatchEvent(ptr("pointermove", to));
	slideOf(root).dispatchEvent(ptr("pointerup", to));
	await tick();
}

/** One press and release on a cell. */
export async function hit(root: Element, ed: EditorInstance, id: string, r: number, c: number, at?: [number, number]): Promise<void> {
	const p = cellPoint(ed, id, r, c, at);
	down(root, ed, id, p);
	slideOf(root).dispatchEvent(ptr("pointerup", p));
	await tick();
}

/** Selects a table: the first press on it. The next press has to come after the double-click window. */
export async function selectTable(root: Element, ed: EditorInstance, id: string): Promise<void> {
	const p = cellPoint(ed, id, 0, 0);
	down(root, ed, id, p);
	slideOf(root).dispatchEvent(ptr("pointerup", p));
	await tick();
	/* The press also counts towards a double-click; later presses use other places or wait this out. */
	ed.lastPress = { id: null, t: 0, x: 0, y: 0 };
}

export const cellSel = (ed: EditorInstance) => {
	const s = ed.debugState() as unknown as { cellSel: { r0: number; c0: number; r1: number; c1: number } | null };
	return s.cellSel ? { r0: s.cellSel.r0, c0: s.cellSel.c0, r1: s.cellSel.r1, c1: s.cellSel.c1 } : null;
};

export const table = (ed: EditorInstance, id: string) => ed.elements().find((e) => e.id === id) as unknown as {
	x: number;
	y: number;
	border: unknown;
	cells: Record<string, unknown>[][];
};

/** Presses a button that is not in the panel: the merge button next to the highlight. */
export async function pressOverlay(root: Element, r: string): Promise<void> {
	const node = role(root, r);
	if (!node) throw new Error(`no ${r} on the slide`);
	node.dispatchEvent(ptr("pointerdown", [0, 0]));
	node.dispatchEvent(ptr("pointerup", [0, 0]));
	click(node);
	await tick();
}

/** The cells of a table, one field of each. */
export const field = (ed: EditorInstance, id: string, key: string): unknown[][] => table(ed, id).cells.map((row) => row.map((c) => c[key]));
