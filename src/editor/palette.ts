/* The smallest colour palette the property panel needs for text colour (K14): the reference
 * implementation's designer picks, shown as rows of swatches. The full palette (Open Color, free
 * choice, other uses) is K29. Swatches are buttons named by their 6-digit upper-case colour code,
 * which is also how the deck stores colours. */
import { h } from "./dom";

/** Five colours per set, in the order main, support, accent, background, text. */
const DESIGNER_PICKS: readonly (readonly string[])[] = [
	["1F3A5F", "3E6DA3", "C9A227", "F5F7FA", "1A1A1A"],
	["8E9AAF", "CBC0D3", "EFD3D7", "FBF6F4", "4A4A4A"],
	["1B4332", "2D6A4F", "95D5B2", "F1FAEE", "1B1B1B"],
	["E76F51", "F4A261", "E9C46A", "FDF6EC", "264653"],
	["22223B", "4A4E69", "9A8C98", "F2E9E4", "22223B"],
	["05668D", "028090", "00A896", "F0F3BD", "02343F"],
	["111111", "444444", "E63946", "FFFFFF", "111111"],
	["3D315B", "6247AA", "B79CED", "F6F4FB", "2B2140"],
];

export function buildPalette(doc: Document): HTMLElement {
	const rows = DESIGNER_PICKS.map((colors) =>
		h(
			doc,
			"div",
			{ cls: "dje-pal-row" },
			colors.map((c) => {
				const sw = h(doc, "button", { cls: "dje-pal-sw", role: "palette-swatch", attrs: { type: "button", title: `#${c}`, "data-color": c } });
				sw.style.background = `#${c}`;
				return sw;
			}),
		),
	);
	return h(doc, "div", { cls: "dje-palette" }, rows);
}
