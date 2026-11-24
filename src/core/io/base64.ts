/* Standard base64 (RFC 4648, "+/" with "=" padding). Written out instead of atob/btoa: those work
 * on binary strings, accept whitespace and missing padding, and the container code needs to know
 * when a data: URL is NOT in canonical form (see canonicalAsset in asset.ts). */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const DECODE = new Map<string, number>(Array.from(ALPHABET, (c, i) => [c, i]));

export function base64Encode(bytes: Uint8Array): string {
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const a = bytes[i] ?? 0;
		const b = bytes[i + 1];
		const c = bytes[i + 2];
		const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
		out += ALPHABET.charAt(n >> 18) + ALPHABET.charAt((n >> 12) & 63);
		out += b === undefined ? "=" : ALPHABET.charAt((n >> 6) & 63);
		out += c === undefined ? "=" : ALPHABET.charAt(n & 63);
	}
	return out;
}

/** The bytes, or null unless `s` is padded base64 using only the 64 alphabet characters. */
export function base64Decode(s: string): Uint8Array | null {
	if (s.length % 4) return null;
	const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
	const out = new Uint8Array((s.length / 4) * 3 - pad);
	let o = 0;
	for (let i = 0; i < s.length; i += 4) {
		let n = 0;
		for (let k = 0; k < 4; k++) {
			const ch = s.charAt(i + k);
			const v = ch === "=" && i + k >= s.length - pad ? 0 : DECODE.get(ch);
			if (v === undefined) return null;
			n = (n << 6) | v;
		}
		// Padding only ever sits in the last group, so the length check drops exactly the padded bytes
		for (let k = 2; k >= 0 && o < out.length; k--) out[o++] = (n >> (k * 8)) & 255;
	}
	return out;
}
