/* Image bytes in a .deck container: the fields that carry them, how a data: URL becomes an asset
 * file and back, and the content hash that names the file. */
import { isObj, own, type Rec } from "../model/util";
import { base64Decode, base64Encode } from "./base64";

export const ASSET_DIR = "assets/";

export const MIME2EXT: Readonly<Record<string, string>> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/gif": "gif",
	"image/webp": "webp",
	"image/svg+xml": "svg",
	"image/bmp": "bmp",
};
export const EXT2MIME: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	svg: "image/svg+xml",
	bmp: "image/bmp",
};
const FALLBACK_MIME = "application/octet-stream";

/** MIME type an asset file name is read back as. */
export function mimeOfName(name: string): string {
	const ext = (name.split(".").pop() ?? "").toLowerCase();
	return own(EXT2MIME, ext) ?? FALLBACK_MIME;
}

/* Content-addressed file name. Not crypto.subtle: that only exists in secure contexts, and the
   reference app runs from file://. Collisions are resolved by comparing bytes (dehydrate).
   ⚠ The multiplications are float64 on purpose and must stay that way: products above 2^53 lose
   their low bits before >>> 0, and that loss is part of the file format. Math.imul gives proper
   FNV-1a and different names for every existing container (checked against known names in the
   unit tests). */
export function assetHash(b: Uint8Array): string {
	let h1 = 0x811c9dc5 >>> 0;
	let h2 = 0x9e3779b9 >>> 0;
	for (const byte of b) {
		h1 = (((h1 ^ byte) >>> 0) * 0x01000193) >>> 0;
		h2 = (((h2 + byte) >>> 0) * 0x85ebca6b) >>> 0;
		h2 = (h2 ^ (h2 >>> 13)) >>> 0;
	}
	return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** Bytes and file extension of a base64 data: URL; null for anything else (plain-text data: URLs,
 *  broken base64, values that are not data: URLs). */
export function dataUrlDecode(u: string): { bytes: Uint8Array; ext: string } | null {
	const m = /^data:([^;,]*)((?:;[^;,]*)*),/.exec(u);
	if (!m || !/;base64$/i.test(m[2] ?? "")) return null;
	const bytes = base64Decode(u.slice(m[0].length));
	if (!bytes) return null;
	return { bytes, ext: own(MIME2EXT, m[1] || FALLBACK_MIME) ?? "bin" };
}

/** The data: URL an asset file is read back as. */
export function assetDataUrl(name: string, base64: string): string {
	return `data:${mimeOfName(name)};base64,${base64}`;
}

/** Bytes and extension of a data: URL that reads back from its asset file as exactly the same
 *  string. Anything else (a MIME type without an extension, MIME parameters, upper case,
 *  whitespace or non-zero padding bits in the base64) stays inline in deck.json, because moving it
 *  out would change the value on the next open. */
export function canonicalAsset(u: string): { bytes: Uint8Array; ext: string } | null {
	const d = dataUrlDecode(u);
	if (!d) return null;
	return assetDataUrl(`x.${d.ext}`, base64Encode(d.bytes)) === u ? d : null;
}

/** A field holding image bytes or a reference to them. */
export interface AssetSlot {
	readonly holder: Rec;
	readonly key: string;
}

/* Three fields carry bytes: image dataUrl, page bgImage, video cover. They are collected from every
   element whatever its type (unknown types keep their fields), and from the master too, which is
   not under deck.pages: walking pages alone would silently drop a logo on the master. */
export function assetSlots(deck: Rec): AssetSlot[] {
	const out: AssetSlot[] = [];
	const take = (o: unknown, key: string): void => {
		if (isObj(o) && typeof o[key] === "string" && o[key]) out.push({ holder: o, key });
	};
	const elements = (list: unknown): void => {
		if (!Array.isArray(list)) return;
		for (const el of list as unknown[]) {
			take(el, "dataUrl");
			take(el, "cover");
		}
	};
	if (Array.isArray(deck.pages)) {
		for (const p of deck.pages as unknown[]) {
			take(p, "bgImage");
			if (isObj(p)) elements(p.elements);
		}
	}
	if (isObj(deck.master)) elements(deck.master.elements);
	return out;
}
