/* How much room a text of a native chart takes, in px. Fonts are not known here, so widths are estimates on the
 * wide side. */
import { pt2px } from "../model/constants";

export const LINE = 1.2;

/** A text size of the native chart in px, as everything is counted here; nativeMap() always gives one. */
export const px = (pt: unknown): number => pt2px(Number(pt));

/** Width of one line of text in ems. */
function ems(line: string): number {
	let w = 0;
	for (const c of line) w += c >= "\u2e80" ? 1 : /[A-Z@%&mwMW]/.test(c) ? 0.9 : 0.6;
	return w;
}
const split = (s: string): string[] => s.split(/\r?\n/);

export const widthOf = (s: string, size: number): number => Math.max(...split(s).map(ems)) * size;
export const linesOf = (s: string): number => split(s).length;
/** Lines of a text that is wrapped at a width. */
export const wrappedLines = (s: string, size: number, most: number): number => split(s).reduce((a, line) => a + Math.max(1, Math.ceil((ems(line) * size) / most)), 0);

/* The insets DrawingML gives a text body that sets none: 0.1 inch at the sides, 0.05 above and below. */
export const INSET_X = 9.6;
export const INSET_Y = 4.8;
/* No part takes more than this share: the most they can take together leaves something for the plot area in a chart
   of any size (title, legend and two names one above the other, or the legend and two names side by side). */
export const MOST = { title: 0.3, legend: 0.25, legendWide: 0.4, name: 0.12, nameWide: 0.25, sliceLabel: 0.2, edge: 0.05 };

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v));
/** Whether a word of the option means the middle. */
export const middle = (v: unknown): boolean => v === "middle" || v === "center";

/** In pixels. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** What is still free of the chart while its parts are placed. */
export interface Free {
	readonly W: number;
	readonly H: number;
	l: number;
	t: number;
	r: number;
	b: number;
	/** Boxes at the top a name over the axis may stand beside. */
	readonly top: Box[];
}

export const meetsAcross = (a: Box, x: number, w: number): boolean => a.x < x + w && x < a.x + a.w;
