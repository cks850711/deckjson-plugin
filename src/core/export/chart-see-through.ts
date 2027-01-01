/* See-through colors of native charts (X29). The format keeps how solid a color is inside the color, and the export
 * library takes six digits only, at a dozen places. So each see-through color goes through the library as a color that
 * is nowhere else in the chart, and the finished chart part gets the real one with its alpha in place of it. */
import { readColor, type ReadColor } from "../model/css-color";
import { isObj, type Rec } from "../model/util";

/** The real colors, by the digits that stand for them. */
export type SeeThrough = ReadonlyMap<string, ReadColor>;

/** The settings of an option that hold a color, or a list of them. */
const KEYS = new Set(["color", "borderColor", "backgroundColor"]);
/** The first color that stands for another one. None of those the export writes by itself is near it. */
const FIRST = 0x01f00d;
const SIX = 0x1000000;

export class StandIns {
	readonly real = new Map<string, ReadColor>();
	private next = FIRST;
	/** `used`: the solid colors of the chart, which can stand for no other. */
	private constructor(private readonly used: ReadonlySet<string>) {}

	/** The option with every see-through color replaced. One without any is the same object. */
	static take(option: Rec): { option: Rec; standIns: StandIns } {
		const used = new Set<string>();
		let any = false;
		eachColor(option, (c) => {
			used.add(c.hex);
			any ||= c.alpha < 1;
		});
		const standIns = new StandIns(used);
		return { option: any ? (mapColors(option, (text, c) => (c.alpha < 1 ? standIns.of(c) : text)) as Rec) : option, standIns };
	}

	/** The digits that stand for a color; its own when nothing shows through. */
	private of({ hex, alpha }: ReadColor): string {
		if (alpha >= 1) return hex;
		for (const [digits, c] of this.real) if (c.hex === hex && c.alpha === alpha) return digits;
		let digits: string;
		do digits = (this.next++ % SIX).toString(16).padStart(6, "0").toUpperCase();
		while (this.used.has(digits));
		this.real.set(digits, { hex, alpha });
		return digits;
	}

	/** Six digits with an opacity of the option on top; they may stand for a see-through color already. */
	fade(digits: string, opacity: number): string {
		const c = this.real.get(digits) ?? { hex: digits, alpha: 1 };
		return this.of({ hex: c.hex, alpha: c.alpha * opacity });
	}
}

function eachColor(v: unknown, see: (c: ReadColor) => void): void {
	mapColors(v, (text, c) => {
		see(c);
		return text;
	});
}

/** A copy with what `to` makes of each color. */
function mapColors(v: unknown, to: (text: string, c: ReadColor) => string, isColor = false): unknown {
	if (typeof v === "string") {
		const c = isColor ? readColor(v) : null;
		return c ? to(v, c) : v;
	}
	if (Array.isArray(v)) return (v as unknown[]).map((x) => mapColors(x, to, isColor));
	return isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapColors(x, to, KEYS.has(k))])) : v;
}

/** The chart part with the real colors. An alpha that is there already, of an area for example, goes on top. */
export function patchSeeThrough(xml: string, real: SeeThrough): string {
	if (!real.size) return xml;
	return xml.replace(/<a:srgbClr val="(\w{6})"(?:\/>|>\s*<a:alpha val="(\d+)"\/>\s*<\/a:srgbClr>)/g, (all: string, digits: string, alpha?: string) => {
		const c = real.get(digits);
		return c ? `<a:srgbClr val="${c.hex}"><a:alpha val="${Math.round(c.alpha * Number(alpha ?? 100000))}"/></a:srgbClr>` : all;
	});
}
