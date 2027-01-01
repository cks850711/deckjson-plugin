/* Decks with videos in them, for the V01 tests. Not a test file itself. */
import { deckToBytes } from "../../src/core/io/container";
import { MediaStore } from "../../src/core/io/media-store";
import { zipEntries } from "./zip-entries";

export type Rec = Record<string, unknown>;

/** `size` bytes that differ for every `seed` and are no text. */
export function videoBytes(seed: number, size = 5000): Uint8Array {
	const b = new Uint8Array(size);
	for (let i = 0, x = seed * 7919 + 13; i < size; i++) b[i] = (x = (x * 1103515245 + 12345) % 2147483648) >> 16;
	return b;
}

export const V1 = "3f2a91c0d4e5b677.mp4";
export const V2 = "00112233445566ff.webm";

export const video = (id: string, media?: unknown, extra: Rec = {}): Rec => ({
	id, type: "video", x: 40, y: 40, w: 320, h: 180, mode: "local",
	src: { name: `${id}.mp4`, durationSec: 3, natW: 640, natH: 360 },
	...(media === undefined ? {} : { media }), ...extra,
});
export const text = (id: string, s = id): Rec => ({ id, type: "text", x: 40, y: 400, w: 300, h: 60, paras: [{ runs: [{ text: s }] }] });
export const deckOf = (...pages: Rec[][]): Rec => ({ format: "deckjson", version: 1, lang: "zh-TW", pages: pages.map((elements, i) => ({ id: `p${String(i + 1)}`, elements })) });

/** A store that holds `videos`. */
export async function storeOf(videos: Record<string, Uint8Array>): Promise<MediaStore> {
	const store = new MediaStore();
	for (const [name, bytes] of Object.entries(videos)) await store.put(name, bytes);
	return store;
}

/** The .deck file of `deck` with `videos` in it. */
export async function fileOf(deck: object, videos: Record<string, Uint8Array>): Promise<Uint8Array> {
	return deckToBytes(deck, { media: await storeOf(videos) });
}
export const asBuffer = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** The videos in a .deck file, read without the code under test: they are stored as they are. */
export function videosIn(file: Uint8Array | ArrayBuffer): Record<string, Uint8Array> {
	const b = file instanceof Uint8Array ? file : new Uint8Array(file);
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const out: Record<string, Uint8Array> = {};
	for (const e of zipEntries(b)) {
		const name = /^assets\/(.+\.(?:mp4|m4v|mov|webm))$/.exec(e.name)?.[1];
		if (name === undefined) continue;
		if (e.method !== 0) throw new Error(`${e.name} is packed`);
		const at = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
		out[name] = b.slice(at, at + e.size);
	}
	return out;
}

interface Els {
	pages: { elements: Rec[] }[];
	master?: { elements: Rec[] };
}
/** Every element of a deck as read, page after page. */
export const elementsOf = (deck: unknown): Rec[] => (deck as Els).pages.flatMap((p) => p.elements);
/** The bytes each video of a .deck file has, by element id; null for one that has none. */
export function videosByElement(deck: unknown, file: Uint8Array | ArrayBuffer): Record<string, Uint8Array | null> {
	const files = videosIn(file);
	return Object.fromEntries(elementsOf(deck).filter((e) => e.type === "video").map((e) => [String(e.id), files[String(e.media)] ?? null]));
}
