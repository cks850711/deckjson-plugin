import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DECK_MIME, deckFromBytes, deckToBytes } from "../../src/core/io/container";
import { assetHash } from "../../src/core/io/asset";
import { mediaHash, MediaStore } from "../../src/core/io/media-store";
import { deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosByElement, videosIn } from "./v01-helpers";
import { rawZip, storedEntry } from "./zip-bomb";

// V01: what a video is called, and that a name never stands for another video than the one it was given to.

const A = videoBytes(1);
const SAME_LENGTH = videoBytes(2);
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const contentOf = async (store: MediaStore, name: string) => new Uint8Array(await (store.get(name) as Blob).arrayBuffer());
afterEach(() => void vi.restoreAllMocks());

/** The file of `deck` whose video `name` is packed and damaged. */
const damagedFile = (deck: object, name = V1) => rawZip([storedEntry("mimetype", enc(DECK_MIME)), storedEntry("deck.json", enc(JSON.stringify(deck))), { name: `assets/${name}`, packed: new Uint8Array([255, 255, 255, 1]), method: 8, declared: 900 }]);

describe("V01 the name of a new video", () => {
	it("V01 is the first 16 digits of its SHA-256", async () => {
		expect(await mediaHash(enc("abc"))).toBe("ba7816bf8f01cfea");
		expect(await new MediaStore().add(A, "MP4")).toBe(`${createHash("sha256").update(A).digest("hex").slice(0, 16)}.mp4`);
		expect(await mediaHash(A.subarray(10, 20))).toBe(createHash("sha256").update(A.slice(10, 20)).digest("hex").slice(0, 16));
	});

	it("V01 is made once: opening, saving and opening again compute none, and keep the name another program gave", async () => {
		const file = await fileOf(deckOf([video("v", V1)]), { [V1]: A });
		const digest = vi.spyOn(crypto.subtle, "digest");
		const store = new MediaStore();
		const deck = await deckFromBytes(file, {}, store);
		const saved = await deckToBytes(deck as object, { media: store });
		await deckFromBytes(saved, {}, store);
		expect(Object.keys(videosIn(saved))).toEqual([V1]);
		expect(digest).not.toHaveBeenCalled();
		await store.add(A, "mp4");
		expect(digest).toHaveBeenCalledOnce();
	});

	it("V01 is another one for two long videos that only differ at the start, which the hash of the pictures takes for one", async () => {
		/* Two heads that assetHash() forgets over the same 25 KB behind them, found by trying. */
		const made = (head: number): Uint8Array => {
			let st = 0;
			const next = (): number => {
				st = (st + 0x6d2b79f5) | 0;
				let t = Math.imul(st ^ (st >>> 15), st | 1);
				t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
				return ((t ^ (t >>> 14)) >>> 24) & 255;
			};
			const out = new Uint8Array(25_016);
			st = head;
			for (let i = 0; i < 16; i++) out[i] = next();
			st = 1;
			for (let i = 16; i < out.length; i++) out[i] = next();
			return out;
		};
		const [one, two] = [made(1136), made(5691)];
		expect(assetHash(one)).toBe(assetHash(two));
		expect(await mediaHash(one)).not.toBe(await mediaHash(two));
	});
});

describe("V01 the store", () => {
	it("V01 two videos of one length that come under one name are told apart by their bytes", async () => {
		const store = new MediaStore();
		expect(await store.put(V1, A)).toBe(V1);
		const second = await store.put(V1, SAME_LENGTH);
		expect(second).not.toBe(V1);
		expect(await contentOf(store, V1)).toEqual(A);
		expect(await contentOf(store, second)).toEqual(SAME_LENGTH);
	});

	it("V01 a name that is reserved has no content, and gets only the one it was reserved for", async () => {
		const store = new MediaStore();
		const mine = await store.reserve(V1, "x");
		expect(mine).toBe(V1);
		expect(store.get(mine)).toBeUndefined();
		expect(await store.reserve(V1, "x")).toBe(mine);
		const other = await store.reserve(V1, "y");
		expect(new Set([mine, other, await store.reserve(V1), await store.reserve(V1), await store.put(V1, SAME_LENGTH)]).size).toBe(5);
		store.give(mine, A);
		store.give(mine, SAME_LENGTH);
		expect(await contentOf(store, mine)).toEqual(A);
		expect(store.get(mine)?.type).toBe("video/mp4");
		expect(store.awaiting("x")).toBeUndefined();
		expect(store.awaiting("y")).toBe(other);
		expect(store.awaiting("")).toBeUndefined();
	});
});

describe("V01 a numbered name whose video the file does not have", () => {
	it("V01 is not filled with what another deck has under that number, nor with another video of its own", async () => {
		const numbered = V1.replace(".", "-1.");
		const store = new MediaStore();
		for (const bytes of [A, SAME_LENGTH]) await store.put(V1, bytes);
		expect(store.get(numbered)).toBeDefined();
		const data = await fileOf(deckOf([video("v", numbered), video("w", V1)]), { [V1]: videoBytes(3) });
		const deck = await deckFromBytes(data, {}, store);
		expect(videosByElement(deck, await deckToBytes(deck as object, { media: store }))).toEqual({ v: null, w: videoBytes(3) });
		expect(store.openedFrom(data)?.missing.get(numbered)).toBe(elementsOf(deck)[0]?.media);
	});
});

describe("V01 a damaged video in the file", () => {
	it("V01 is known as damaged, and another deck's video with its name is not put in its place", async () => {
		const store = new MediaStore();
		await deckFromBytes(await fileOf(deckOf([video("a", V1)]), { [V1]: A }), {}, store);
		const file = damagedFile(deckOf([video("v", V1), text("t")]));
		const deck = await deckFromBytes(file, {}, store);
		const name = String(elementsOf(deck)[0]?.media);
		expect(store.openedFrom(file)?.damaged).toEqual([name]);
		const saved = await deckToBytes(deck as object, { media: store });
		expect(videosByElement(deck, saved)).toEqual({ v: null });
	});
});
