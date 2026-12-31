/* The four shapes of chart data a table can show (C03), each as the same set of small steps on the
 * option: categories with one list of values per series, named items with a value (a pie), indicators
 * with one list per shape (a radar), and points that share their X (a scatter chart). A step writes the
 * one place it is for: a point written as an object keeps its own colour and label, and a list gets
 * empty points only where a later one has to be reached. Rows and columns count from 0 here, without
 * the names. chart-table.ts decides which charts get here. */
import { readNumber, scalarOf } from "./chart-number";
import { isBeyond, waitingOf } from "./chart-radar";
import { addToLegend, dropFromLegend, renameInLegend, shiftSeriesIndex } from "./chart-refs";
import { arr, cloneJson, isRec, text, type Rec } from "./util";

export interface ChartTable {
	readonly kind: "cat" | "items" | "radar" | "xy" | "pairs" | "bubble";
	readonly rows: number;
	readonly cols: number;
	/** The first column holds numbers, not names. */
	readonly numericFirst: boolean;
	/** There is one column of values and there can be no other. */
	readonly fixedCols: boolean;
	/** Whether column `c` holds the X of the series whose values are in the next one; such a column has no name. */
	isX?(c: number): boolean;
	/** Whether column `c` holds the sizes of the series whose values are in the one before; it has no name either. */
	isSize?(c: number): boolean;
	/** How many columns of the sheet a series has, when each has an X of its own: X, Y and maybe a size. */
	readonly stride?: 2 | 3;
	/** Whether the point of a cell has no bubble because of its size, and how many of them there are. */
	isOff?(r: number, c: number): boolean;
	readonly undrawn?: number;
	/** How many numbers of a radar chart lie beyond the ends of their spokes; isOff() is true for those. */
	readonly beyond?: number;
	/** Whether the circles of a bubble chart follow the sizes (chart-bubble.ts). */
	readonly follows?: boolean;
	/** To be called after the last of the steps that belong together. */
	settle?(): void;
	first(r: number): unknown;
	setFirst(r: number, to: string | number | null): void;
	name(c: number): string;
	setName(c: number, name: string): void;
	value(r: number, c: number): unknown;
	setValue(r: number, c: number, n: number | null): void;
	/** Puts an empty row before row `at` (at the end when `at` is `rows`). */
	addRow(at: number): void;
	dropRow(at: number): void;
	/** Puts an empty column before column `at`, with the look of the one in front of it. */
	addCol(at: number, name: string): void;
	dropCol(at: number): void;
}

/** The list under `key`, made when there is none. */
export function listAt(o: Rec, key: string): unknown[] {
	if (!Array.isArray(o[key])) o[key] = [];
	return o[key] as unknown[];
}

function fill(list: unknown[], length: number, empty: unknown): void {
	while (list.length < length) list.push(empty);
}

/** A list that ends before `at` is left as it is: what it does not say is empty already. */
function open(list: unknown[], at: number, empty: unknown): void {
	if (at <= list.length) list.splice(at, 0, empty);
}

/** `old` with the text `to`: an object keeps what else it says, a number stays a number when it can. */
function relabel(old: unknown, to: string | number | null): unknown {
	if (isRec(old)) {
		old.value = relabel(old.value, to);
		return old;
	}
	const n = typeof old === "number" && typeof to === "string" ? readNumber(to) : undefined;
	return typeof n === "number" && String(n) === to ? n : to;
}

function setPoint(list: unknown[], r: number, n: number | null): void {
	fill(list, r, null);
	const old = list[r];
	if (isRec(old)) old.value = n;
	else list[r] = n;
}

/** Takes the colours out, so that the new series gets the next one of the palette. */
function uncolour(o: Rec): void {
	for (const key of ["itemStyle", "lineStyle", "areaStyle"]) if (isRec(o[key])) Reflect.deleteProperty(o[key], "color");
	for (const key of ["emphasis", "blur", "select"]) if (isRec(o[key])) uncolour(o[key]);
}

/** A series (or a shape of a radar chart) that looks like `last` and has nothing in it yet. What marks single
 *  points or lines belongs to the data of the other one. */
function another(last: unknown, name: string): Rec {
	const o: Rec = isRec(last) ? cloneJson(last) : {};
	for (const key of ["id", "data", "value", "markLine", "markPoint", "markArea", "catPoints"]) Reflect.deleteProperty(o, key);
	uncolour(o);
	o.name = name;
	return o;
}

/** Steps on the series that are the columns, the same for categories and for points. */
export function seriesCols(op: Rec, ss: Rec[]): { name: (c: number) => string; setName: (c: number, name: string) => void; put: (at: number, name: string, data: unknown[]) => void; dropCol: (at: number) => void } {
	const name = (c: number): string => text(ss[c]?.name);
	return {
		name,
		setName(c, now) {
			const s = ss[c];
			if (!s) return;
			const old = name(c);
			if (now === "") Reflect.deleteProperty(s, "name");
			else s.name = now;
			renameInLegend(op, old, now, ss.some((x) => text(x.name) === old));
		},
		put(at, now, data) {
			const s = another(ss[at - 1] ?? ss[0], now);
			s.data = data;
			const list = listAt(op, "series");
			const place = at > 0 ? list.indexOf(ss[at - 1]) + 1 : 0;
			list.splice(place, 0, s);
			ss.splice(at, 0, s);
			shiftSeriesIndex(op, place, 1);
			addToLegend(op, now, name(at - 1));
		},
		dropCol(at) {
			const [s] = ss.splice(at, 1);
			if (!s) return;
			const list = listAt(op, "series");
			const place = list.indexOf(s);
			list.splice(place, 1);
			shiftSeriesIndex(op, place, -1);
			const gone = text(s.name);
			if (!ss.some((x) => text(x.name) === gone)) dropFromLegend(op, gone);
		},
	};
}

export function catTable(op: Rec, ss: Rec[], axis: Rec): ChartTable {
	const cats = listAt(axis, "data");
	const cols = seriesCols(op, ss);
	const rows = (): number => ss.reduce((n, s) => Math.max(n, arr(s.data).length), cats.length);
	return {
		kind: "cat",
		numericFirst: false,
		fixedCols: false,
		get rows() {
			return rows();
		},
		get cols() {
			return ss.length;
		},
		first: (r) => scalarOf(cats[r]),
		setFirst(r, to) {
			fill(cats, r, "");
			cats[r] = relabel(cats[r], to);
		},
		name: cols.name,
		setName: cols.setName,
		value: (r, c) => scalarOf(arr(ss[c]?.data)[r]),
		setValue(r, c, n) {
			const s = ss[c];
			if (s) setPoint(listAt(s, "data"), r, n);
		},
		addRow(at) {
			fill(cats, Math.max(at, rows()), "");
			cats.splice(at, 0, "");
			for (const s of ss) open(listAt(s, "data"), at, null);
		},
		dropRow(at) {
			cats.splice(at, 1);
			for (const s of ss) listAt(s, "data").splice(at, 1);
		},
		addCol: (at, name) => cols.put(at, name, Array.from({ length: rows() }, () => null)),
		dropCol: cols.dropCol,
	};
}

export function itemTable(op: Rec, s: Rec): ChartTable {
	const items = listAt(s, "data");
	const nameOf = (item: unknown): string => (isRec(item) ? text(item.name) : "");
	const used = (name: string): boolean => items.some((x) => nameOf(x) === name);
	return {
		kind: "items",
		numericFirst: false,
		fixedCols: true,
		get rows() {
			return items.length;
		},
		cols: 1,
		first: (r) => nameOf(items[r]),
		setFirst(r, to) {
			const old = nameOf(items[r]);
			const item = items[r];
			const now = text(to);
			if (isRec(item)) item.name = now;
			else items[r] = { value: item, name: now };
			renameInLegend(op, old, now, used(old));
		},
		name: () => text(s.name),
		setName(_c, now) {
			if (now === "") Reflect.deleteProperty(s, "name");
			else s.name = now;
		},
		value: (r) => scalarOf(items[r]),
		setValue: (r, _c, n) => setPoint(items, r, n),
		addRow: (at) => void items.splice(at, 0, { name: "", value: null }),
		dropRow(at) {
			const [gone] = items.splice(at, 1);
			if (!used(nameOf(gone))) dropFromLegend(op, nameOf(gone));
		},
		addCol: () => undefined,
		dropCol: () => undefined,
	};
}

/** The list of values of one shape of a radar chart, which may be written as nothing but that list. */
const spokes = (shape: unknown): unknown[] => arr(isRec(shape) ? shape.value : shape);

/** Adding and deleting a spoke, with its value in each shape and what waits there for a chart of another kind. */
const spokeRows = (marks: Rec[], shapes: unknown[]): Pick<ChartTable, "addRow" | "dropRow"> => ({
	addRow(at) {
		/* The new spoke gets the scale of the one before it: without one ECharts makes it up from the values. */
		const last = marks[at - 1] ?? marks[at];
		marks.splice(at, 0, { name: "", ...(last?.max !== undefined ? { max: last.max } : {}), ...(last?.min !== undefined ? { min: last.min } : {}) });
		for (const x of shapes) {
			open(spokes(x), at, null);
			fill(spokes(x), marks.length, null);
			open(waitingOf(x) ?? [], at, null);
		}
	},
	dropRow(at) {
		marks.splice(at, 1);
		for (const x of shapes) for (const list of [spokes(x), waitingOf(x)]) list?.splice(at, 1);
	},
});

export function radarTable(op: Rec, s: Rec, radar: Rec): ChartTable {
	const marks = listAt(radar, "indicator") as Rec[];
	const shapes = listAt(s, "data");
	/* `text` is what older options call the name. */
	const key = (mark: Rec | undefined): string => (mark && mark.name === undefined && mark.text !== undefined ? "text" : "name");
	const nameOf = (c: number): string => (isRec(shapes[c]) ? text(shapes[c].name) : "");
	const used = (name: string): boolean => shapes.some((_x, c) => nameOf(c) === name);
	const isOff = (r: number, c: number): boolean => isBeyond(marks[r], spokes(shapes[c])[r]);
	const rows = spokeRows(marks, shapes);
	return {
		kind: "radar",
		isOff,
		get beyond() {
			return shapes.reduce<number>((n, _x, c) => n + marks.filter((_m, r) => isOff(r, c)).length, 0);
		},
		numericFirst: false,
		fixedCols: false,
		get rows() {
			return marks.length;
		},
		get cols() {
			return shapes.length;
		},
		first: (r) => marks[r]?.[key(marks[r])],
		setFirst(r, to) {
			const mark = marks[r];
			if (mark) mark[key(mark)] = to;
		},
		name: nameOf,
		setName(c, now) {
			const old = nameOf(c);
			const shape = shapes[c];
			if (isRec(shape)) shape.name = now;
			else shapes[c] = { value: shape, name: now };
			renameInLegend(op, old, now, used(old));
		},
		value: (r, c) => spokes(shapes[c])[r],
		setValue(r, c, n) {
			const list = spokes(shapes[c]);
			fill(list, r, null);
			list[r] = n;
		},
		addRow: rows.addRow,
		dropRow: rows.dropRow,
		addCol(at, name) {
			const shape = another(shapes[at - 1] ?? shapes[0], name);
			shape.value = marks.map(() => null);
			shapes.splice(at, 0, shape);
			addToLegend(op, name, nameOf(at - 1));
		},
		dropCol(at) {
			const gone = nameOf(at);
			shapes.splice(at, 1);
			if (!used(gone)) dropFromLegend(op, gone);
		},
	};
}

/** The [x, y] of a point, which may be an object that has more to say about it. */
export const pairOf = (point: unknown): unknown[] => arr(scalarOf(point));

export function xyTable(op: Rec, ss: Rec[]): ChartTable {
	const cols = seriesCols(op, ss);
	const points = (c: number): unknown[] => arr(ss[c]?.data);
	const xs = (): unknown[] => points(0).map((p) => pairOf(p)[0]);
	const numericFirst = xs().every((x) => x === null || typeof x === "number");
	return {
		kind: "xy",
		numericFirst,
		fixedCols: false,
		get rows() {
			return points(0).length;
		},
		get cols() {
			return ss.length;
		},
		first: (r) => pairOf(points(0)[r])[0],
		setFirst(r, to) {
			ss.forEach((_s, c) => {
				const pair = pairOf(points(c)[r]);
				if (pair.length) pair[0] = numericFirst ? to : relabel(pair[0], to);
			});
		},
		name: cols.name,
		setName: cols.setName,
		value: (r, c) => pairOf(points(c)[r])[1],
		setValue(r, c, n) {
			const pair = pairOf(points(c)[r]);
			if (pair.length) pair[1] = n;
		},
		addRow(at) {
			for (const s of ss) listAt(s, "data").splice(at, 0, [numericFirst ? null : "", null]);
		},
		dropRow(at) {
			for (const s of ss) listAt(s, "data").splice(at, 1);
		},
		addCol: (at, name) => cols.put(at, name, xs().map((x) => [x, null])),
		dropCol: cols.dropCol,
	};
}
