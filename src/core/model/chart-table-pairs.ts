/* The data table of a scatter chart whose series have X values of their own (C04): two columns for each series, X and
 * then Y, side by side as such data stands in a spreadsheet. The first X is the first column of the table, so its
 * columns are Y, X, Y, X, Y ... from there. A series is as long as it is: the rows of a longer one are empty for it.
 * A bubble chart (C05) has a third column for each series, the size. */
import { countUndrawn, isUndrawn, largestPx, setLargest } from "./chart-bubble";
import { scalarOf } from "./chart-number";
import { listAt, pairOf, seriesCols, type ChartTable } from "./chart-table-kinds";
import { arr, type Rec } from "./util";

export function pairsTable(op: Rec, ss: Rec[], stride: 2 | 3 = 2): ChartTable {
	/* The series of a column, and which of the numbers of its points it holds. */
	const placeOf = (c: number): { s: number; k: number } => ({ s: Math.floor((c + 1) / stride), k: (c + 1) % stride });
	const none = (): null[] => Array.from({ length: stride }, () => null);
	const cols = seriesCols(op, ss);
	const isX = (c: number): boolean => placeOf(c).k === 0;
	const isY = (c: number): boolean => placeOf(c).k === 1;
	const read = (r: number, s: number, k: number): unknown => pairOf(arr(ss[s]?.data)[r])[k];
	const write = (r: number, s: number, k: number, n: unknown): void => {
		const series = ss[s];
		if (!series) return;
		const list = listAt(series, "data");
		while (list.length <= r) list.push(none());
		if (!Array.isArray(scalarOf(list[r]))) list[r] = none();
		const point = pairOf(list[r]);
		while (point.length < k) point.push(null);
		point[k] = n;
	};
	return {
		kind: "pairs",
		numericFirst: true,
		fixedCols: false,
		isX,
		stride,
		get rows() {
			return ss.reduce((n, s) => Math.max(n, arr(s.data).length), 0);
		},
		get cols() {
			return ss.length * stride - 1;
		},
		first: (r) => read(r, 0, 0),
		setFirst: (r, to) => write(r, 0, 0, to),
		name: (c) => (isY(c) ? cols.name(placeOf(c).s) : ""),
		setName(c, name) {
			if (isY(c)) cols.setName(placeOf(c).s, name);
		},
		value(r, c) {
			const { s, k } = placeOf(c);
			return read(r, s, k);
		},
		setValue(r, c, n) {
			const { s, k } = placeOf(c);
			write(r, s, k, n);
		},
		addRow(at) {
			for (const s of ss) if (at <= arr(s.data).length) listAt(s, "data").splice(at, 0, none());
		},
		dropRow(at) {
			for (const s of ss) listAt(s, "data").splice(at, 1);
		},
		/* The new series comes behind the one of the column before; its X is as empty as its Y. */
		addCol: (at, name) => cols.put(at === 0 ? 0 : placeOf(at - 1).s + 1, name, []),
		dropCol: (at) => cols.dropCol(placeOf(at).s),
	};
}

/** The table of a bubble chart. Its circles are drawn anew after each change, when they followed the sizes before it. */
export function bubbleTable(op: Rec, ss: Rec[]): ChartTable {
	const px = largestPx(op, ss);
	const size = (c: number): boolean => c % 3 === 1;
	const base = pairsTable(op, ss, 3);
	return Object.defineProperties(base, {
		kind: { value: "bubble" },
		isSize: { value: size },
		isOff: { value: (r: number, c: number) => px !== null && size(c) && isUndrawn(arr(ss[Math.floor((c + 1) / 3)]?.data)[r]) },
		undrawn: { get: () => (px === null ? 0 : countUndrawn(ss)) },
		follows: { value: px !== null },
		settle: { value: () => (px === null ? undefined : setLargest(ss, px)) },
	});
}
