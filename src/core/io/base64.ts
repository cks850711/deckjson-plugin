/* Standard base64 (RFC 4648, "+/" with "=" padding). Written out instead of atob/btoa: those work
 * on binary strings, accept whitespace and missing padding, and the container code needs to know
 * when a data: URL is NOT in canonical form (see canonicalAsset in asset.ts). */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const DECODE = new Map<string, number>(Array.from(ALPHABET, (c, i) => [c, i]));

/* Written into a byte array and decoded once: building the text 4 characters at a time took 1.7 s
   for 32 MiB, this takes 0.03 s, and opening a deck encodes every picture it holds. */
const CODES = Uint8Array.from(ALPHABET, (c) => c.charCodeAt(0));
const PAD = 61;
const code = (i: number): number => CODES[i] ?? PAD;

export function base64Encode(bytes: Uint8Array): string {
	const out = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
	let o = 0;
	for (let i = 0; i < bytes.length; i += 3) {
		const a = bytes[i] ?? 0;
		const b = bytes[i + 1];
		const c = bytes[i + 2];
		const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
		out[o++] = code(n >> 18);
		out[o++] = code((n >> 12) & 63);
		out[o++] = b === undefined ? PAD : code((n >> 6) & 63);
		out[o++] = c === undefined ? PAD : code(n & 63);
	}
	return new TextDecoder().decode(out);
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
