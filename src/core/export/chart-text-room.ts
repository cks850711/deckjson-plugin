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
