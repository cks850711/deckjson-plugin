/* Fonts of native charts. The export library writes one face per text and only as latin (the legend also
 * as cs), "Arial" when it is given none, so PowerPoint drew Chinese in its own default font (X10). A font
 * set in the chart's option (X11) travels through the library as the face of its text, marked with OWN;
 * once the part is written, patchChartFonts() turns every face into latin, ea and cs. */
import type { Fonts } from "../model/types";
import { isObj, type Rec } from "../model/util";
import type { Opts } from "./runs";
import { fontTags, sameFace, xmlAttr } from "./xml";

const OWN = "own:";
const POINT = "point:";

/* Words of CSS that stand for whatever font the reader has: there is no name to write into the file. */
const GENERIC = new Set(
	("serif sans-serif monospace cursive fantasy system-ui ui-serif ui-sans-serif ui-monospace ui-rounded math emoji fangsong " +
		"-apple-system blinkmacsystemfont inherit initial unset revert revert-layer").split(" "),
);

/** The first real font of a CSS font list, or null. */
export function firstFont(list: string): string | null {
	for (const m of list.matchAll(/"([^"]*)"|'([^']*)'|[^,"']+/g)) {
		const name = (m[1] ?? m[2] ?? m[0]).replace(/\s+/g, " ").trim();
		if (name && !GENERIC.has(name.toLowerCase())) return name;
	}
	return null;
}

const family = (style: unknown): string => {
	const f = isObj(style) ? style.fontFamily : null;
	return typeof f === "string" ? f.trim() : "";
};

/** The face a text style names, ready for an attribute; "" when it names none. */
export const ownFace = (style: unknown): string => xmlAttr(firstFont(family(style)) ?? "");

/** The mark of a face for the label of one point: unlike the ones of a series it says nothing about the texts after it. */
export const pointFace = (face: string): string => POINT + face;

/** The faces the option sets for the texts of the chart, as options for the export library. As on the canvas, a text
 *  without a font takes the one of the whole chart, and one set to a generic family does not. `xAxis` and `yAxis` are
 *  given as the library names them: category (or x) axis first. */
export function chartFontOpts(op: Rec, ss: readonly Rec[], catAx: Rec, valAx: Rec): Opts {
	const rec = (v: unknown): Rec => (isObj(v) ? v : {});
	const face = (style: unknown): string => xmlAttr(firstFont(family(style) || family(op.textStyle)) ?? "");
	const own = (style: unknown): string | undefined => (face(style) ? OWN + face(style) : undefined);
	const numbers = ss.map((s) => face(s.label));
	return {
		titleFontFace: own(rec(op.title).textStyle),
		// Without a face, size or color the library writes no text properties for the legend, so there would
		// be nothing to put a font in
		legendFontFace: own(rec(op.legend).textStyle) ?? "Arial",
		catAxisLabelFontFace: own(catAx.axisLabel),
		catAxisTitleFontFace: own(catAx.nameTextStyle),
		valAxisLabelFontFace: own(valAx.axisLabel),
		valAxisTitleFontFace: own(valAx.nameTextStyle),
		// The library has one face for the numbers of all series: the faces go in together, a line for each
		// series (a name never holds a line break), and patchChartFonts() takes them apart
		dataLabelFontFace: numbers.some((f) => f) ? OWN + numbers.join("\n") : undefined,
	};
}

/** The faces of the numbers for the series in the opposite order. */
export const reverseNumberFaces = (faces: unknown): string | undefined =>
	typeof faces === "string" ? OWN + faces.slice(OWN.length).split("\n").reverse().join("\n") : undefined;

/** The chart part with latin, ea and cs for every text: its own font in all three, like a run with a font of its own
 *  in a text box, otherwise the fonts text boxes get. */
export function patchChartFonts(xml: string, mode: string, F: Fonts): string {
	const deck = fontTags(F.latin, mode, F);
	let ser = -1;
	let inside = false;
	// The numbers of the series being read: a pie writes "Arial" for them once more, after the ones it was given
	let numbers = deck;
	return xml.replace(/<c:ser>|<\/c:ser>|<a:latin typeface="([^"]*)"[^>]*\/>(?:\s*<a:(?:ea|cs)\b[^>]*\/>)*/g, (m: string, face?: string) => {
		if (face === undefined) {
			inside = m === "<c:ser>";
			if (inside) ser++;
			numbers = deck;
			return m;
		}
		if (face.startsWith(POINT)) return face === POINT ? deck : sameFace(face.slice(POINT.length));
		if (!face.startsWith(OWN)) return numbers;
		const name = face.slice(OWN.length).split("\n")[inside ? ser : 0];
		const tags = name ? sameFace(name) : deck;
		if (inside) numbers = tags;
		return tags;
	});
}
