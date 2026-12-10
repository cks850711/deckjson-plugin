/* A short fingerprint of some bytes or text, for noticing that a file is not the one we last read or wrote
 * (cyrb53 over the bytes plus the length). It is not a security hash: it only has to tell a changed file from
 * an unchanged one, and a clash would need two different files of the same length to agree in 53 bits.
 * Pure code, so it works the same in Obsidian and in a test. */

function cyrb53(read: (i: number) => number, length: number, seed: number): number {
	let h1 = 0xdeadbeef ^ seed;
	let h2 = 0x41c6ce57 ^ seed;
	for (let i = 0; i < length; i++) {
		const c = read(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** `length-fingerprint` of the bytes. */
export function hashBytes(data: ArrayBuffer | Uint8Array): string {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	return `${String(bytes.length)}-${cyrb53((i) => bytes[i] ?? 0, bytes.length, 0).toString(16)}`;
}

/** Fingerprint of a string (a vault path, for the name of its working copy). */
export function hashText(text: string): string {
	return cyrb53((i) => text.charCodeAt(i), text.length, 7).toString(16).padStart(14, "0");
}

/** Whether two byte buffers hold the same bytes. */
export function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
	if (a.byteLength !== b.byteLength) return false;
	const x = new Uint8Array(a);
	const y = new Uint8Array(b);
	for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
	return true;
}
