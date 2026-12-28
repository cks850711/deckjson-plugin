/* What the labels of native pies and doughnuts say (X19). The canvas shows the name of a slice unless the option
 * has a text of its own; the export library shows the value. A native label can hold the name of the series, that
 * of the slice, the value and the percentage, always in this order, with one separator between them. Of a text that
 * is made of more than that, the parts are kept and the rest is lost. */
import { isObj, text, type Rec } from "../model/util";
import { isBlank } from "./chart-values";
import { xmlAttr } from "./xml";

/** What one label says; null for a label that is not drawn. */
export interface PieText {
	/** Letters of the ECharts template: a the series, b the slice, c the value, d the percentage. */
	readonly parts: ReadonlySet<string>;
	readonly separator: string | null;
	/** Decimals of the percentage. */
	readonly digits: number;
}

const rec = (v: unknown): Rec => (isObj(v) ? v : {});
const items = (s: Rec): unknown[] => (Array.isArray(s.data) ? (s.data as unknown[]) : []);
const own = (d: unknown): Rec => (Array.isArray(d) ? {} : rec(d));
const valueOf = (d: unknown): unknown => (isObj(d) && !Array.isArray(d) ? d.value : d);

/** The label of a slice: what it does not set comes from the series. */
export const sliceLabel = (s: Rec, d: unknown): Rec => ({ ...rec(s.label), ...rec(own(d).label) });
/** Unlike any other series a pie has labels unless they are switched off; null and 0 do that as well as false. */
export const sliceLabelShown = (label: Rec): boolean => label.show === undefined || !!label.show;

/** The parts of a text and what goes between them. In its own order a text keeps what it has there, if that is the
 *  same everywhere and opens no bracket; a native percentage always has its sign. */
function read(formatter: unknown): { parts: Set<string>; separator: string | null; whole: boolean } {
	const pieces = typeof formatter === "string" ? formatter.replace(/\r\n?/g, "\n").replace(/\{([abcd])0\}/g, "{$1}").replace(/\{d\}%/g, "{d}").split(/\{([abcd])\}/) : [];
	const bare = typeof formatter === "string" && /\{d0?\}(?!%)/.test(formatter);
	const letters = pieces.filter((_p, i) => i % 2);
	const between = pieces.filter((_p, i) => !(i % 2)).slice(1, -1);
	const parts = new Set(letters.length ? letters : ["b"]);
	// Nothing before the first part or after the last one
	const ends = !pieces.length || (letters.length > 0 && !pieces[0] && !pieces[pieces.length - 1] && !bare);
	if (parts.size < 2) return { parts, separator: null, whole: ends && letters.length < 2 };
	const [first = ""] = between;
	const ordered = letters.every((l, i) => i === 0 || l > (letters[i - 1] ?? ""));
	const same = first !== "" && between.every((b) => b === first);
	const kept = same && !/[([{（［｛【「]/.test(first) && (ordered || /^[\s,;:|/·、，；：-]+$/.test(first));
	return { parts, separator: kept ? first : between.some((b) => b.includes("\n")) ? "\n" : ", ", whole: ends && kept && ordered };
}

/** The label of each slice, with as many decimals of a percentage as the canvas shows: up to two, none that are 0. */
export function pieTexts(s: Rec): (PieText | null)[] {
	const list = items(s);
	const values = list.map((d) => Math.max(0, Number(valueOf(d)) || 0));
	const sum = values.reduce((a, b) => a + b, 0) || 1;
	const most = typeof s.percentPrecision === "number" ? Math.max(0, Math.min(6, Math.round(s.percentPrecision))) : 2;
	return list.map((d, i) => {
		const label = sliceLabel(s, d);
		if (!sliceLabelShown(label) || label.formatter === "" || isBlank(valueOf(d))) return null;
		const percent = String(Number((((values[i] ?? 0) / sum) * 100).toFixed(most)));
		const { parts, separator } = read(label.formatter);
		return { parts, separator, digits: (percent.split(".")[1] ?? "").length };
	});
}

/** Whether a label that is drawn says something a native one cannot. */
export function pieTextLost(s: Rec): boolean {
	const list = items(s);
	return pieTexts(s).some((t, i) => t !== null && (!read(sliceLabel(s, list[i]).formatter).whole || (t.digits > 0 && t.parts.has("c") && t.parts.has("d"))));
}

/** The texts as they come out, to measure them; "" for a label that is not drawn. */
export const pieLabelTexts = (s: Rec, names: readonly unknown[]): string[] =>
	pieTexts(s).map((t, i) => {
		if (!t) return "";
		const say: Readonly<Record<string, string>> = { a: text(s.name), b: text(names[i]), c: text(valueOf(items(s)[i])), d: `99.${"9".repeat(t.digits)}%` };
		return ["a", "b", "c", "d"].filter((p) => t.parts.has(p)).map((p) => say[p]).join(t.separator ?? "");
	});

const FLAGS = [["showVal", "c"], ["showCatName", "b"], ["showSerName", "a"], ["showPercent", "d"]] as const;

function patchLabel(xml: string, t: PieText | null): string {
	let out = xml;
	for (const [tag, part] of FLAGS) out = out.replace(new RegExp(`(<c:${tag} val=")\\d`), `$1${t?.parts.has(part) ? 1 : 0}`);
	if (!t) return out;
	// The number format goes for the value and the percentage alike: beside a value a percentage has no decimals
	if (t.parts.has("d") && !t.parts.has("c")) out = out.replace(/(<c:numFmt formatCode=")[^"]*/, `$1${t.digits ? `0.${"0".repeat(t.digits)}` : "0"}%`);
	const { separator } = t;
	return separator === null ? out : out.replace(/<c:showBubbleSize val="\d"\/>/, (end) => `${end}<c:separator>${xmlAttr(separator)}</c:separator>`);
}

/** The chart part with the labels of a pie saying what they say on the canvas. A label that is deleted stays so. */
export const patchPieTexts = (xml: string, texts: readonly (PieText | null)[]): string =>
	xml.replace(/<c:dLbl>\s*<c:idx val="(\d+)"\/>[\s\S]*?<\/c:dLbl>/g, (m, idx: string) => (m.includes("<c:delete") ? m : patchLabel(m, texts[Number(idx)] ?? null)));
