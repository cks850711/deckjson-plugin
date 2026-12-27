import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* K82: the text of the bar shown while the master is edited reads against its background (WCAG
 * contrast, 4.5 at least). The bar's colours are fixed values, the same in a dark and a light theme:
 * the test fails if one of them turns into a theme variable, which it cannot compute. */
const css = readFileSync("src/editor/editor.css", "utf8");

function declared(selector: string, property: string): string | undefined {
	const escaped = selector.replace(/[.]/g, "\\.");
	const body = new RegExp(`(?:^|\\n)\\.deckjson-editor ${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
	return new RegExp(`(?:^|\\n)\\s*${property}: ([^;]+);`).exec(body)?.[1];
}

type Rgb = [number, number, number];
function rgb(value: string): Rgb {
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
	if (!hex) throw new Error(`not a fixed colour: ${value}`);
	const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
	return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}
const light = (c: Rgb): number =>
	c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] as number), 0);
function contrast(a: Rgb, b: Rgb): number {
	const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
}
/** What is seen of `top` drawn with `opacity` over `under`. */
const over = (top: Rgb, under: Rgb, opacity: number): Rgb => top.map((v, i) => v * opacity + (under[i] as number) * (1 - opacity)) as Rgb;

describe("K82 the master bar", () => {
	const bar = rgb(declared(".dje-master-bar", "background") ?? "");
	const ink = rgb(declared(".dje-master-bar", "color") ?? "");

	it("K82 its title and its small line have a contrast of 4.5 or more", () => {
		expect(contrast(ink, bar)).toBeGreaterThanOrEqual(4.5);
		const faded = Number(declared(".dje-master-text small", "opacity") ?? "1");
		expect(contrast(over(ink, bar, faded), bar)).toBeGreaterThanOrEqual(4.5);
	});

	it("K82 the button that leaves master editing has a contrast of 4.5 or more", () => {
		expect(contrast(rgb(declared(".dje-master-done", "color") ?? ""), rgb(declared(".dje-master-done", "background") ?? ""))).toBeGreaterThanOrEqual(4.5);
	});
});
