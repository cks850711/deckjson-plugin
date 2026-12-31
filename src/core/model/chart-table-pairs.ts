/* The data table of a scatter chart whose series have X values of their own (C04): two columns for each series, X and
 * then Y, side by side as such data stands in a spreadsheet. The first X is the first column of the table, so its
 * columns are Y, X, Y, X, Y ... from there. A series is as long as it is: the rows of a longer one are empty for it. */
import { scalarOf } from "./chart-number";
import { listAt, pairOf, seriesCols, type ChartTable } from "./chart-table-kinds";
import { arr, type Rec } from "./util";

/** The series of a column, and whether it holds its X. */
const placeOf = (c: number): { s: number; k: 0 | 1 } => ({ s: Math.floor((c + 1) / 2), k: c % 2 === 0 ? 1 : 0 });

export function pairsTable(op: Rec, ss: Rec[]): ChartTable {
	const cols = seriesCols(op, ss);
	const isX = (c: number): boolean => placeOf(c).k === 0;
	const read = (r: number, s: number, k: 0 | 1): unknown => pairOf(arr(ss[s]?.data)[r])[k];
	const write = (r: number, s: number, k: 0 | 1, n: unknown): void => {
		const series = ss[s];
		if (!series) return;
		const list = listAt(series, "data");
		while (list.length <= r) list.push([null, null]);
		if (!Array.isArray(scalarOf(list[r]))) list[r] = [null, null];
		pairOf(list[r])[k] = n;
	};
	return {
		kind: "pairs",
		numericFirst: true,
		fixedCols: false,
		isX,
		get rows() {
			return ss.reduce((n, s) => Math.max(n, arr(s.data).length), 0);
		},
		get cols() {
			return ss.length * 2 - 1;
		},
		first: (r) => read(r, 0, 0),
		setFirst: (r, to) => write(r, 0, 0, to),
		name: (c) => (isX(c) ? "" : cols.name(placeOf(c).s)),
		setName(c, name) {
			if (!isX(c)) cols.setName(placeOf(c).s, name);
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
			for (const s of ss) if (at <= arr(s.data).length) listAt(s, "data").splice(at, 0, [null, null]);
		},
		dropRow(at) {
			for (const s of ss) listAt(s, "data").splice(at, 1);
		},
		/* The new series comes behind the one of the column before; its X is as empty as its Y. */
		addCol: (at, name) => cols.put(at === 0 ? 0 : placeOf(at - 1).s + 1, name, []),
		dropCol: (at) => cols.dropCol(placeOf(at).s),
	};
}
