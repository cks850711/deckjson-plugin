/* Whole circles in the plot area of a bubble chart. PowerPoint cuts off what reaches out of it, the canvas does not. So
 * the axes of a bubble chart that are free to find their ends (askRoom() marks them) go on far enough for every circle,
 * as they do in PowerPoint. How far depends on the size of the chart, the circles and the round numbers ECharts picks for
 * the ends, so ECharts is asked again with a little more until everything fits. */
import { circlesOf, isBubbles, isFree, largestPx, roomAxes } from "../model/chart-bubble";
import { seriesList } from "../model/chart";
import { isRec, type Rec } from "../model/util";
import { canvasPlot, type AxisEnds, type CanvasPlot } from "./chart-steps";

interface Size {
	readonly w: number;
	readonly h: number;
}
/** How far the circles reach out at the low and at the high end of an axis, in px. */
type Reach = [number, number];

/** Less than this is not seen. */
const SLACK = 0.5;
/** The room at one end, in percent of the distance between the lowest and the highest number. That is far more than 100
 *  where the numbers are close together and far from 0, which is on the axis too. */
const STEPS = [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500, 800, 1200, 2000, 3000, 5000];
/** Circles larger than this part of the axis get no room: the points would be pushed together in the middle. */
const MOST_PART = 0.75;

/** The distance from the low end of an axis in px; NaN when its ends are not known. */
const along = (v: number, ends: AxisEnds | null, length: number): number => (ends ? ((v - ends.min) / (ends.max - ends.min)) * length : NaN);

function reaches(ss: readonly Rec[], size: Size, { x, y }: Pick<CanvasPlot, "x" | "y">): { x: Reach; y: Reach } {
	const out: { x: Reach; y: Reach } = { x: [0, 0], y: [0, 0] };
	for (const c of circlesOf(ss)) {
		const at = { x: along(c.x, x, size.w), y: along(c.y, y, size.h) };
		// The canvas draws no circle whose middle is outside
		if (at.x < -SLACK || at.x > size.w + SLACK || at.y < -SLACK || at.y > size.h + SLACK) continue;
		for (const [key, length] of [["x", size.w], ["y", size.h]] as const) {
			if (Number.isNaN(at[key])) continue;
			const [low, high] = out[key];
			out[key] = [Math.max(low, c.px / 2 - at[key]), Math.max(high, at[key] + c.px / 2 - length)];
		}
	}
	return out;
}

/** Whether PowerPoint cuts a circle off in a plot area of this size in px. */
export function isCutOff(ss: readonly Rec[], size: Size, plot: Pick<CanvasPlot, "x" | "y">): boolean {
	const { x, y } = reaches(ss, size, plot);
	return [...x, ...y].some((px) => px > SLACK);
}

interface FreeAxis {
	readonly key: "x" | "y";
	readonly axis: Rec;
	/** Places in STEPS. */
	readonly at: [number, number];
}

/** One more step at every end where a circle reaches out; whether there was any. An axis on which nothing helps is left as
 *  it would be without all this. */
function widen(free: FreeAxis[], reach: { x: Reach; y: Reach }): boolean {
	let more = false;
	for (const one of [...free]) {
		const ends = ([0, 1] as const).filter((i) => reach[one.key][i] > SLACK);
		if (!ends.length) continue;
		more = true;
		for (const i of ends) one.at[i]++;
		const room = one.at.map((n) => STEPS[n]);
		if (room.includes(undefined)) {
			free.splice(free.indexOf(one), 1);
			Reflect.deleteProperty(one.axis, "boundaryGap");
		} else one.axis.boundaryGap = room.map((n) => `${String(n)}%`);
	}
	return more;
}

/** Gives the marked axes of a bubble chart of this size in px the room they need now, no more. */
export function fitBubbleRoom(op: Rec, size: Size): void {
	const marked = roomAxes(op);
	for (const ax of marked) Reflect.deleteProperty(ax, "boundaryGap");
	const free = (["x", "y"] as const).flatMap((key): FreeAxis[] => {
		const axis = op[`${key}Axis`];
		return isRec(axis) && marked.includes(axis) && isFree(axis) ? [{ key, axis, at: [0, 0] }] : [];
	});
	const ss = seriesList(op.series).filter(isRec);
	if (free.length && isBubbles(ss) && largestPx(op, ss) !== null) {
		let plot = canvasPlot(op, size);
		const area = { w: (plot?.area.w ?? 0) * size.w, h: (plot?.area.h ?? 0) * size.h };
		const most = circlesOf(ss).reduce((px, c) => Math.max(px, c.px), 0);
		const small = free.filter(({ key }) => most <= MOST_PART * area[key === "x" ? "w" : "h"]);
		while (plot && widen(small, reaches(ss, area, plot))) plot = canvasPlot(op, size);
	}
	for (const ax of marked) ax.bubbleRoom = Array.isArray(ax.boundaryGap) ? [...(ax.boundaryGap as unknown[])] : true;
}
