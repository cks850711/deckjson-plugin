/* How large PowerPoint draws the circles of a bubble chart (X27), as measured in PowerPoint for Mac on 2027-01-01
 * (the numbers are in x27-bubble-size.test.ts). With q = c:bubbleScale / 100 and L the shorter side of the whole chart
 * less a small edge, the largest circle has the diameter
 *
 *     D = L * 3q / (10 + 3q)
 *
 * wherever the plot area is and however large: 3/13 of L at a scale of 100, and never more than 9/19, at 300. Large
 * axis labels make L smaller. A title and a legend do so only when both axes are hidden. All lengths here are in pt. */
import { fontPoints, PT_PER_PX, TEXT_PT, TITLE_PT } from "../model/option-number";
import { isObj, type Rec } from "../model/util";
import { legendOf, legendSide } from "./chart-layout";
import type { Report } from "./chart-losses";

interface Size {
	readonly w: number;
	readonly h: number;
}

/** What is taken off the shorter side of any chart. */
const EDGE = 10.4;
/** Axis labels up to this size take nothing more. From there on each point takes this much of the height and of the
 *  width: labels of 18 pt took 13.2 and 7. Sizes in between and above were not measured. */
const PLAIN = 9;
const PER_POINT = { high: 1.47, wide: 0.78 };
/** What a title and a legend take of the height for each point of their text; measured at 18 pt, in one line. */
const TITLE = 1.65;
const LEGEND = 1.9;
/** The smallest circle a new chart gets, in px, however small it is. */
const LEAST_PX = 4;
/** The scales the format has; 0 would be no circle at all. */
const [LEAST, MOST] = [1, 300];

const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/** The size of the labels of an axis; 0 when it shows none. */
function labelSize(axis: unknown): number {
	const label = rec(rec(axis).axisLabel);
	return label.show === false ? 0 : (fontPoints(label.fontSize) ?? TEXT_PT);
}

/** L of a chart of this size in px. An axis is taken for hidden when it has no labels: the native chart has its line then,
 *  which was not measured. */
export function bubbleSide(op: Rec, size: Size): number {
	const [w, h] = [size.w * PT_PER_PX - EDGE, size.h * PT_PER_PX - EDGE];
	const [below, beside] = [labelSize(op.xAxis), labelSize(op.yAxis)];
	const over = (points: number): number => Math.max(0, points - PLAIN);
	if (below || beside) return Math.max(1, Math.min(w - over(beside) * PER_POINT.wide, h - over(below) * PER_POINT.high));
	const title = rec(op.title);
	const legend = legendOf(op);
	const high = (title.text ? (fontPoints(rec(title.textStyle).fontSize) ?? TITLE_PT) * TITLE : 0)
		+ (isObj(op.legend) && legend.show !== false && ["t", "b"].includes(legendSide(legend)) ? (fontPoints(rec(legend.textStyle).fontSize) ?? TEXT_PT) * LEGEND : 0);
	return Math.max(1, Math.min(w, h - high));
}

/** The diameter of the largest circle at a scale. */
export const largestAt = (scale: number, side: number): number => (side * 3 * scale) / (1000 + 3 * scale);

/** The scale at which PowerPoint draws the largest circle \`most\` px wide. The format has whole numbers only: from a scale
 *  of 50 on, that moves the diameter by less than 1 %, at 10 by up to 5 %, which is a fraction of a pixel there. */
export function bubbleScale(op: Rec, most: number, size: Size, lost: Report): number {
	const side = bubbleSide(op, size);
	const wide = most * PT_PER_PX;
	const scale = wide < side ? Math.round((1000 * wide) / (3 * (side - wide))) : Infinity;
	if (scale < LEAST || scale > MOST) lost("symbolSize");
	return Math.max(LEAST, Math.min(MOST, scale));
}

/** The diameter in px that PowerPoint gives the largest circle of a new chart of this size. */
export const usualLargest = (op: Rec, size: Size): number => Math.max(LEAST_PX, Math.round(largestAt(100, bubbleSide(op, size)) / PT_PER_PX));
