/* Writings a line break can split (K31). The break position comes from the Unicode line-break rules,
 * which look at characters only: an ordinary space, an en dash and a hyphen are all places where a
 * line may end, so "2 GHz", "2–18" and "F-42%" can land on two lines. PowerPoint does the same, with
 * other fonts and other line widths, so a canvas that did not split them does not prove PowerPoint
 * will not.
 *
 * A pptx has no "keep this together" setting. Only the characters themselves hold a pair together:
 * the no-break space U+00A0 and the non-breaking hyphen U+2011. Which pairs to hold is the writer's
 * call (the same "2–18" may split fine in an English sentence), so this only reports and never
 * rewrites. Plain data in, plain data out; no DOM. */
import { isObj, str, text, type Rec } from "./util";

const UNITS = [
	"GHz", "MHz", "kHz", "THz", "Hz", "dBm", "dB", "mm", "cm", "km", "nm", "μm", "µm", "Å", "m",
	"°C", "°F", "K", "ms", "μs", "ns", "min", "h", "s", "vol%", "wt%", "at%", "%", "r/min", "rpm", "kg/m²", "kg/m2", "g/cm³",
	"mg", "kg", "g", "emu/g", "Oe", "mT", "T", "mA", "A", "mV", "kV", "V", "kW", "mW", "W", "kΩ", "Ω", "MPa", "GPa", "kPa", "Pa",
	"N", "J", "mL", "μL", "L", "eV", "keV", "ppm", "px", "pt", "dpi", "fps", "MB", "GB", "TB", "KB",
];
const escapeRe = (u: string): string => u.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

export interface BreakRule {
	re: RegExp;
	/** Why the writing can split and what holds it together (English, for people reading a report). */
	why: string;
}

export const BREAK_RULES: readonly BreakRule[] = [
	{
		re: new RegExp(`\\d+(?:\\.\\d+)? (${UNITS.map(escapeRe).join("|")})(?![A-Za-zμµ°²³/%])`, "g"),
		why: "a line can break between the number and the unit; use a no-break space (U+00A0)",
	},
	{
		re: /\d+(?:\.\d+)?%? ?[–—~～] ?\d+(?:\.\d+)?%?/g,
		why: "a line can break at the dash; for a range write a word between the numbers with no-break spaces (U+00A0) around it, or use U+2011 as the dash",
	},
	{ re: /[A-Za-zα-ωΑ-Ω]+-\d+(?:\.\d+)?%?/g, why: "a line can break after the hyphen; use a non-breaking hyphen (U+2011)" },
	{ re: /\S+ [<>≤≥] [−\-+]?\d+(?:\.\d+)?/g, why: "a line can break around the comparison sign; use no-break spaces (U+00A0) on both sides" },
];

export interface BreakHit {
	/** Index into BREAK_RULES. */
	rule: number;
	hits: string[];
}

/** Pieces of text -> the fragments each rule finds, a fragment listed once per rule. */
export function breakHits(texts: readonly string[]): BreakHit[] {
	const out: BreakHit[] = [];
	BREAK_RULES.forEach((r, rule) => {
		const hits: string[] = [];
		for (const t of texts) {
			r.re.lastIndex = 0;
			for (const m of String(t).matchAll(r.re)) if (!hits.includes(m[0])) hits.push(m[0]);
		}
		if (hits.length) out.push({ rule, hits });
	});
	return out;
}

const runsText = (runs: unknown): string => (Array.isArray(runs) ? (runs as unknown[]).map((r) => (isObj(r) ? text(r.text) : "")).join("") : "");

/** An equation is not text that wraps: the "x-1" in its LaTeX source must not be reported. */
function isMath(p: Rec): boolean {
	return !!p.math || (typeof p.md === "string" && /^\s*\$\$[\s\S]*\$\$\s*$/.test(p.md));
}

function cellText(c: Rec): string {
	if (Array.isArray(c.runs)) return runsText(c.runs);
	return text(c.md !== null && c.md !== undefined ? c.md : c.text);
}

/** What an element draws on the slide: the paragraphs of a text box or shape and the cells of a table.
 *  Notes are not drawn and a hidden element is not drawn, so neither is read. */
export function breakTexts(e: unknown): string[] {
	if (!isObj(e) || e.hidden) return [];
	const paras = (Array.isArray(e.paras) ? (e.paras as unknown[]) : []).filter(isObj).filter((p) => !isMath(p));
	const texts = paras.map((p) => runsText(p.runs) + (typeof p.md === "string" ? p.md : ""));
	if (e.type !== "table") return texts;
	for (const row of Array.isArray(e.cells) ? (e.cells as unknown[]) : []) {
		for (const c of Array.isArray(row) ? (row as unknown[]) : []) {
			if (isObj(c) && !c.covered) texts.push(cellText(c));
		}
	}
	return texts;
}

export interface BreakSpot {
	/** A page id, or "master" for an element of the master. */
	page: string;
	id: string;
	hits: string[];
}

/** The elements of a deck with such writing, in page order and element order, the master first
 *  (and only while it is on). */
export function breakScan(deck: unknown): BreakSpot[] {
	const out: BreakSpot[] = [];
	const scan = (list: unknown, page: string): void => {
		for (const e of Array.isArray(list) ? (list as unknown[]) : []) {
			if (!isObj(e)) continue;
			const hits = breakHits(breakTexts(e)).flatMap((h) => h.hits);
			if (hits.length && e.id) out.push({ page, id: str(e.id), hits: [...new Set(hits)] });
		}
	};
	if (!isObj(deck)) return out;
	if (isObj(deck.master) && deck.master.on) scan(deck.master.elements, "master");
	for (const g of Array.isArray(deck.pages) ? (deck.pages as unknown[]) : []) if (isObj(g) && g.id) scan(g.elements, str(g.id));
	return out;
}
