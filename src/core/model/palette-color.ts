/* The colour code typed into the palette's full range page (K29). The deck stores a colour as six
 * upper-case hex digits without a hash sign; the field takes what a person types or pastes. */

/** The deck's form of a typed colour code: a leading hash sign and the space around are dropped, the
 *  letters are made capitals. Null when what is left is not exactly six hex digits. */
export function parseHexInput(text: string): string | null {
	const code = text.trim().replace(/^#/, "").toUpperCase();
	return /^[0-9A-F]{6}$/.test(code) ? code : null;
}
