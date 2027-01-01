/* A CSS color check that works without a DOM, used when the caller does not pass the browser's own
 * (`CSS.supports("color", v)`). It decides only which chart colors get reported as unrecognized:
 * the one repair normalization makes (adding "#" to bare 6- or 8-digit hex) comes out the same
 * either way, because no named color consists of hex digits only.
 *
 * It also gives the six digits of a color, for native charts: their parts of a pptx take no other form. */

/** The names of CSS Color 4 with their values. */
const NAMES: ReadonlyMap<string, string> = new Map(
	(
		"aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 " +
		"black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 " +
		"chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c " +
		"cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 " +
		"darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc " +
		"darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f " +
		"darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 " +
		"dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff " +
		"gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f " +
		"grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c " +
		"lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 " +
		"lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 " +
		"lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 " +
		"lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 " +
		"magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db " +
		"mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc " +
		"mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead " +
		"navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 " +
		"palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 " +
		"peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 " +
		"red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 " +
		"seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 " +
		"snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 " +
		"turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32"
	)
		.split(" ")
		.map((pair): [string, string] => [pair.slice(0, -7), pair.slice(-6).toUpperCase()]),
);
/** Words that are valid for a color and have no value of their own. */
const WORDS = new Set("transparent currentcolor inherit initial unset revert".split(" "));

const FUNCS = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(.*\)$/i;

export function isCssColor(v: string): boolean {
	const s = v.trim();
	if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return true;
	if (FUNCS.test(s)) return true;
	return NAMES.has(s.toLowerCase()) || WORDS.has(s.toLowerCase());
}

const NUMBER = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)";
/** Three numbers and maybe an alpha, with commas or without. */
const PARTS = new RegExp(`^(rgb|hsl)a?\\(\\s*(${NUMBER}%?)(?:deg)?[\\s,]+(${NUMBER}%?)[\\s,]+(${NUMBER}%?)\\s*(?:[,/]\\s*(${NUMBER}%?)\\s*)?\\)$`, "i");
const digits = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
/** A number, or a percentage as its share of `whole`. */
const part = (v: string, whole: number): number => (v.endsWith("%") ? (parseFloat(v) * whole) / 100 : parseFloat(v));

/** The formula of CSS Color 4; the saturation and lightness are percentages with or without their sign. */
function hslHex(hue: number, saturation: number, lightness: number): string {
	const [s, l] = [saturation, lightness].map((v) => Math.max(0, Math.min(100, v)) / 100) as [number, number];
	const channel = (n: number): string => {
		const k = (((n + hue / 30) % 12) + 12) % 12;
		return digits(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
	};
	return channel(0) + channel(8) + channel(4);
}

/** A color as the six digits of its solid form and how solid it is, from 0 to 1. */
export interface ReadColor {
	readonly hex: string;
	readonly alpha: number;
}

/** What a name, hex, rgb() or hsl() says. Null for any other form and for what is no color. */
export function readColor(v: string): ReadColor | null {
	const s = v.trim();
	/* No color is this long. A longer text comes from a broken or a made-up file: its numbers can be too large to
	   count with, and PARTS takes seconds to turn it down. */
	if (s.length > 100) return null;
	const hex = /^#?([0-9a-f]{3,8})$/i.exec(s)?.[1]?.toUpperCase();
	if (hex) {
		const full = hex.length < 5 ? [...hex].map((c) => c + c).join("") : hex;
		if (full.length === 6) return { hex: full, alpha: 1 };
		return full.length === 8 ? { hex: full.slice(0, 6), alpha: parseInt(full.slice(6), 16) / 255 } : null;
	}
	const m = PARTS.exec(s);
	if (!m) {
		const named = NAMES.get(s.toLowerCase());
		return named ? { hex: named, alpha: 1 } : null;
	}
	const [, kind = "", a = "", b = "", c = "", alpha = "1"] = m;
	return {
		hex: kind.toLowerCase() === "rgb" ? [a, b, c].map((x) => digits(part(x, 255))).join("") : hslHex(parseFloat(a), parseFloat(b), parseFloat(c)),
		alpha: Math.max(0, Math.min(1, part(alpha, 1))),
	};
}

/** The six digits of a color nothing shows through; null for one with an alpha below 1 too. */
export function solidHex(v: string): string | null {
	const c = readColor(v);
	return c && c.alpha === 1 ? c.hex : null;
}
