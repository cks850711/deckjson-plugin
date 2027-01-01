/* The title of a native chart at the side the option puts it at (X14). Text alignment does nothing for a title of one
 * line: PowerPoint makes its box as wide as the text and centers that box, unless it has a place of its own. The format
 * takes only the top left corner, so a title at the right needs the width of its text. That is an estimate here; a
 * little too wide leaves a few px at the edge, too narrow would push the title out of the chart. */
import { settingNumber } from "../model/option-number";
import { isObj, own, text, type Rec } from "../model/util";
import { clamp, INSET_X, INSET_Y } from "./chart-text-room";

/** ECharts leaves this much around the text of a title. */
const PADDING = 5;
/** More than this share of the chart is no line of a title: it is wrapped. */
export const TITLE_WIDE = 0.8;

const rec = (v: unknown): Rec => (isObj(v) && !Array.isArray(v) ? v : {});
const given = (v: unknown): boolean => v !== undefined && v !== null && v !== "auto";

/** Widths of the letters of Arial in ems, rounded up; most others are close to the digits. */
const LETTERS: ReadonlyArray<readonly [RegExp, number]> = [
	[/[ijl'|]/, 0.26],
	[/[\sIft.,:;!/\\[\]]/, 0.28],
	[/[-r()`{}"*]/, 0.4],
	[/[ckszvxyJ]/, 0.5],
	[/[mM]/, 0.84],
	[/[GOQ]/, 0.78],
	[/W/, 0.95],
	[/[A-Z&+<=>~]/, 0.73],
	[/[%@]/, 1.02],
];
const letter = (c: string): number => (c >= "\u2e80" ? 1 : (LETTERS.find(([set]) => set.test(c))?.[1] ?? 0.56));
const closeWidth = (s: string, size: number): number => Math.max(...s.split(/\r?\n/).map((line) => [...line].reduce((w, c) => w + letter(c), 0))) * size;

/** Where a title is meant to be: a side with the distance from it, as a number of px and a share of the chart. */
interface Side {
	readonly from: "left" | "right";
	readonly px: number;
	readonly share: number;
}

function distance(v: unknown): { px: number; share: number } | null {
	const percent = typeof v === "string" ? /^(.*)%\s*$/.exec(v) : null;
	const n = settingNumber(percent ? percent[1] : v);
	return n === undefined ? null : percent ? { px: 0, share: n / 100 } : { px: n, share: 0 };
}

/** The side the title stands at; null for one in the middle. Without a word it stands at the left, as on the canvas. */
export function titleSide(title: Rec): Side | null {
	if (given(title.left)) {
		const word = own({ left: "left", right: "right" } as const, title.left);
		if (word) return { from: word, px: 0, share: 0 };
		const at = distance(title.left);
		return at && at.share !== 0.5 ? { from: "left", ...at } : null;
	}
	if (!given(title.right)) return { from: "left", px: 0, share: 0 };
	const at = distance(title.right);
	return at && { from: "right", ...at };
}

/** The top left corner of the box of the title in px, for a text `wide` px wide in a chart `total` px wide. */
function cornerOf(title: Rec, wide: number, total: number): { x: number; y: number } | null {
	const side = titleSide(title);
	if (!side) return null;
	const pad = settingNumber(title.padding) ?? PADDING;
	const edge = side.px + side.share * total + pad - INSET_X;
	const box = Math.min(total, Math.min(wide, total * TITLE_WIDE) + 2 * INSET_X);
	return { x: clamp(side.from === "left" ? edge : total - edge - box, 0, total - box), y: Math.max(0, PADDING - INSET_Y) };
}

/** The place of the title in px, or null when it is left to PowerPoint. */
export const titleCorner = (option: unknown, size: number, total: number): { x: number; y: number } | null => {
	const title = rec(rec(option).title);
	return title.text ? cornerOf(title, closeWidth(text(title.text), size), total) : null;
};

/** The left end of the room the title takes, `wide` px of text counted on the wide side. */
export const titleRoomLeft = (option: unknown, wide: number, total: number): number | null => cornerOf(rec(rec(option).title), wide, total)?.x ?? null;
