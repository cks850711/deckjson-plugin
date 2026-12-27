/* What else in an ECharts option speaks of a series, or of a slice, by its name or its place (C03): the
 * legend's own list and the names it hides, and the settings that say which series they are for. They
 * have to follow when the data table renames, adds or deletes one. A legend without a list needs
 * nothing: ECharts takes the names from the series then. */
import { hasOwn, isRec, setOwn, text, type Rec } from "./util";

const recs = (v: unknown): Rec[] => (Array.isArray(v) ? (v as unknown[]) : [v]).filter(isRec);

const nameIn = (entry: unknown): string => text(isRec(entry) ? entry.name : entry);

/** Every legend of the option that lists its names. */
const lists = (op: Rec): { legend: Rec; data: unknown[] }[] => recs(op.legend).flatMap((legend) => (Array.isArray(legend.data) ? [{ legend, data: legend.data as unknown[] }] : []));

/** The first legend that lists names gets one more, behind `after` when that is in it. */
export function addToLegend(op: Rec, name: string, after = ""): void {
	const [first] = lists(op);
	if (name === "" || !first) return;
	const i = after === "" ? -1 : first.data.findIndex((e) => nameIn(e) === after);
	first.data.splice(i < 0 ? first.data.length : i + 1, 0, name);
}

/** `old` is now called `now`; `kept` when something else still has the old name, which then stays in the legend.
 *  What the legend left out before stays out. */
export function renameInLegend(op: Rec, old: string, now: string, kept: boolean): void {
	if (now === "") {
		if (!kept) dropFromLegend(op, old);
		return;
	}
	if (old === "") addToLegend(op, now);
	for (const { data } of lists(op)) {
		const i = old === "" ? -1 : data.findIndex((e) => nameIn(e) === old);
		if (i < 0) continue;
		const entry = data[i];
		if (kept) data.splice(i + 1, 0, now);
		else if (isRec(entry)) entry.name = now;
		else data[i] = now;
	}
	for (const { selected } of recs(op.legend)) {
		if (!isRec(selected) || !hasOwn(selected, old)) continue;
		setOwn(selected, now, selected[old]);
		if (!kept) Reflect.deleteProperty(selected, old);
	}
}

export function dropFromLegend(op: Rec, name: string): void {
	if (name === "") return;
	for (const { legend, data } of lists(op)) legend.data = data.filter((e) => nameIn(e) !== name);
	for (const { selected } of recs(op.legend)) if (isRec(selected)) Reflect.deleteProperty(selected, name);
}

/** The series at place `at` of the list came (`by` 1) or went (-1): `seriesIndex` of the colour maps and the brush
 *  goes on meaning the series it meant. A colour map that was only for the one that went goes too. */
export function shiftSeriesIndex(op: Rec, at: number, by: 1 | -1): void {
	const move = (n: unknown): unknown => (typeof n !== "number" || n < at ? n : n + by);
	const orphans = new Set<Rec>();
	for (const o of [...recs(op.visualMap), ...recs(op.brush)]) {
		const now = o.seriesIndex;
		if (now === undefined || now === null || typeof now === "string") continue;
		const left = (Array.isArray(now) ? (now as unknown[]) : [now]).filter((n) => by === 1 || n !== at).map(move);
		if (!left.length) orphans.add(o);
		else o.seriesIndex = Array.isArray(now) ? left : left[0];
	}
	if (!orphans.size) return;
	for (const key of ["visualMap", "brush"]) {
		const v = op[key];
		if (Array.isArray(v)) op[key] = (v as unknown[]).filter((o) => !isRec(o) || !orphans.has(o));
		else if (isRec(v) && orphans.has(v)) Reflect.deleteProperty(op, key);
	}
}
