import { describe, expect, it } from "vitest";
import { DECK_MIME, deckFromBytes, deckToBytes } from "../../src/core/io/container";
import { mediaNames } from "../../src/core/io/media";
import { MediaStore } from "../../src/core/io/media-store";
import { DeckError } from "../../src/core/model/errors";
import { normalizeDeck } from "../../src/core/model/normalize";
import { deckOf, elementsOf, fileOf, storeOf, text, V1, V2, video, videoBytes, videosByElement, videosIn, type Rec } from "./v01-helpers";
import { deflatedEntry, MIB, rawZip, storedEntry, zerosPacked } from "./zip-bomb";
import { zipEntries } from "./zip-entries";

// V01: the videos of a .deck are files in its container. A build that cannot play or insert them still has to give
// them back whole when it saves.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const MIMETYPE = storedEntry("mimetype", enc(DECK_MIME));

/** Opens a file the way a tab does, lets `change` at the deck, and saves it. */
async function reopen(file: Uint8Array, change: (deck: Rec) => void = () => undefined, store = new MediaStore()) {
	const { deck } = normalizeDeck(await deckFromBytes(file, {}, store));
	change(deck as unknown as Rec);
	return { deck: deck as unknown as Rec, store, file: await deckToBytes(deck, { media: store }) };
}
const refusal = (p: Promise<unknown>): Promise<unknown> => p.then(() => null, (e: unknown) => e);

describe("V01 a deck with videos is opened, changed and saved", () => {
	it("V01 every byte is there: two elements with one video, and another video on a later page", async () => {
		const before = await fileOf(deckOf([video("a", V1), text("t"), video("b", V1)], [video("c", V2)]), { [V1]: A, [V2]: B });
		const after = await reopen(before, (d) => void Object.assign(elementsOf(d)[1] as Rec, { x: 99 }));
		expect(videosIn(after.file)).toEqual({ [V1]: A, [V2]: B });
		const again = await deckFromBytes(after.file);
		expect(videosByElement(again, after.file)).toEqual({ a: A, b: A, c: B });
		expect(elementsOf(again)[1]?.x).toBe(99);
	});

	it("V01 a video on the master is kept too", async () => {
		const deck = { ...deckOf([text("t")]), master: { on: true, elements: [video("m", V1)] } };
		expect(videosIn((await reopen(await fileOf(deck, { [V1]: A }))).file)).toEqual({ [V1]: A });
	});

	it("V01 the deck in memory has only the name, and the videos are not packed in the file", async () => {
		const { deck, file } = await reopen(await fileOf(deckOf([video("a", V1)]), { [V1]: A }));
		expect(elementsOf(deck)[0]?.media).toBe(V1);
		expect(JSON.stringify(deck).length).toBeLessThan(1000);
		expect(zipEntries(file).find((e) => e.name === `assets/${V1}`)?.method).toBe(0);
	});

	it("V01 a video no element has any more is not written", async () => {
		const { file, deck } = await reopen(await fileOf(deckOf([video("a", V1), video("b", V2)]), { [V1]: A, [V2]: B }), (d) => void (d.pages as { elements: Rec[] }[])[0]?.elements.shift());
		expect(elementsOf(deck)).toHaveLength(1);
		expect(videosIn(file)).toEqual({ [V2]: B });
	});

	it("V01 saving the same deck twice gives the same bytes, and so does saving what was just opened", async () => {
		const deck = deckOf([video("a", V2, { cover: PNG }), video("b", V1)]);
		const store = await storeOf({ [V1]: A, [V2]: B });
		const one = await deckToBytes(deck, { media: store });
		expect(await deckToBytes(deck, { media: store })).toEqual(one);
		const fresh = new MediaStore();
		expect(await deckToBytes((await deckFromBytes(one, {}, fresh)) as object, { media: fresh })).toEqual(one);
		expect(new Set(zipEntries(one).map((e) => `${String(e.dosDate)} ${String(e.dosTime)}`)).size).toBe(1);
	});

	it("V01 a deck without videos gives the same file whether the store is there or not", async () => {
		const deck = deckOf([text("t"), video("old")]);
		expect(await deckToBytes(deck, { media: await storeOf({ [V1]: A }) })).toEqual(await deckToBytes(deck));
	});
});

describe("V01 two videos under one name", () => {
	it("V01 two decks with one name for different videos: each keeps its own, also when both are saved", async () => {
		const store = new MediaStore();
		const one = await reopen(await fileOf(deckOf([video("a", V1)]), { [V1]: A }), undefined, store);
		const two = await reopen(await fileOf(deckOf([video("a", V1), video("b", V1)]), { [V1]: B }), undefined, store);
		expect(videosByElement(one.deck, one.file)).toEqual({ a: A });
		expect(videosByElement(two.deck, two.file)).toEqual({ a: B, b: B });
		expect(elementsOf(two.deck)[0]?.media).toBe("3f2a91c0d4e5b677-1.mp4");
	});

	it("V01 a deck that has both the name and the numbered one keeps them apart in a store that knows the second", async () => {
		const n1 = "3f2a91c0d4e5b677-1.mp4";
		const store = await storeOf({ [V1]: B });
		const { deck, file } = await reopen(await fileOf(deckOf([video("a", V1), video("b", n1)]), { [V1]: A, [n1]: B }), undefined, store);
		expect(videosByElement(deck, file)).toEqual({ a: A, b: B });
	});

	it("V01 the same deck opened again takes no second place in the store", async () => {
		const store = new MediaStore();
		const file = await fileOf(deckOf([video("a", V1)]), { [V1]: A });
		await Promise.all([reopen(file, undefined, store), reopen(file, undefined, store)]);
		expect(elementsOf((await reopen(file, undefined, store)).deck)[0]?.media).toBe(V1);
		expect(store.get("3f2a91c0d4e5b677-1.mp4")).toBeUndefined();
	});

	it("V01 a new video gets the name its bytes have in a .deck; one with the same name and other bytes gets a number", async () => {
		const store = new MediaStore();
		const name = await store.add(A, "mp4");
		expect(name).toMatch(/^[0-9a-f]{16}\.mp4$/);
		expect(await store.add(A.slice(), "mp4")).toBe(name);
		expect(await store.add(A, "exe")).toBeNull();
		const taken = await storeOf({ [String(name)]: B });
		expect(await taken.add(A, "mp4")).toBe(String(name).replace(".", "-1."));
		expect(store.get(String(name))?.type).toBe("video/mp4");
	});
});

describe("V01 a deck whose video is not there", () => {
	it("V01 opens, keeps the name, is saved without it and opens again", async () => {
		const before = await fileOf(deckOf([video("a", V1), text("t")]), {});
		expect(videosIn(before)).toEqual({});
		const once = await reopen(before);
		const twice = await reopen(once.file);
		expect(elementsOf(twice.deck).map((e) => e.media)).toEqual([V1, undefined]);
		expect(videosIn(twice.file)).toEqual({});
	});

	it("V01 is whole again once the store has the video from elsewhere", async () => {
		const { file } = await reopen(await fileOf(deckOf([video("a", V1)]), {}), undefined, await storeOf({ [V1]: A }));
		expect(videosIn(file)).toEqual({ [V1]: A });
	});

	it("V01 a damaged entry is a video that is not there; the other one is", async () => {
		const json = enc(JSON.stringify(deckOf([video("a", V1), video("b", V2)])));
		const file = rawZip([MIMETYPE, storedEntry("deck.json", json), { name: `assets/${V1}`, packed: new Uint8Array([255, 255, 255, 1]), method: 8, declared: 900 }, storedEntry(`assets/${V2}`, B)]);
		expect(videosIn((await reopen(file)).file)).toEqual({ [V2]: B });
	});

	it("V01 a plain JSON deck with a name opens", async () => {
		const { deck } = await reopen(enc(JSON.stringify(deckOf([video("a", V1)]))));
		expect(mediaNames(deck)).toEqual([V1]);
	});
});

describe("V01 how much an open unpacks", () => {
	const json = enc(JSON.stringify(deckOf([video("a", V1)])));
	const withVideo = (entry: Parameters<typeof rawZip>[0][number]) => rawZip([MIMETYPE, storedEntry("deck.json", json), entry]);

	it("V01 a video that is stored as it is does not count against the pictures' ceiling", async () => {
		const store = new MediaStore();
		await deckFromBytes(withVideo(storedEntry(`assets/${V1}`, A)), { totalMax: json.length }, store);
		expect(store.get(V1)?.size).toBe(A.length);
	});

	it("V01 a packed one does, whatever size it says it has", async () => {
		const packed = deflatedEntry(`assets/${V1}`, A);
		const file = withVideo(packed);
		const e = await refusal(deckFromBytes(file, { totalMax: json.length + A.length - 1 }, new MediaStore()));
		expect(e).toBeInstanceOf(DeckError);
		expect((e as DeckError).code).toBe("tooLarge");
		const store = new MediaStore();
		await deckFromBytes(file, { totalMax: json.length + A.length }, store);
		expect(new Uint8Array(await (store.get(V1) as Blob).arrayBuffer())).toEqual(A);
		const bomb = withVideo({ name: `assets/${V1}`, packed: zerosPacked(40), method: 8, declared: 100 });
		expect(((await refusal(deckFromBytes(bomb, { totalMax: 8 * MIB }, new MediaStore()))) as DeckError).code).toBe("tooLarge");
	});

	it("V01 entries that lie over each other cannot give more than the file has", async () => {
		const names = Array.from({ length: 40 }, (_, i) => `${i.toString(16).padStart(16, "0")}.mp4`);
		const deck = enc(JSON.stringify(deckOf(names.map((n, i) => video(`v${String(i)}`, n)))));
		const file = rawZip([MIMETYPE, storedEntry("deck.json", deck), ...names.map((n, i) => storedEntry(`assets/${n}`, i < 39 ? new Uint8Array(0) : videoBytes(3, 60_000)))]);
		/* Every video is made to reach to the end of the last one, over the headers of those between. */
		const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
		const dir = v.getUint32(file.length - 6, true);
		for (let p = dir; v.getUint32(p, true) === 0x02014b50; p += 46 + v.getUint16(p + 28, true)) {
			if (!new TextDecoder().decode(file.subarray(p + 46, p + 46 + v.getUint16(p + 28, true))).startsWith("assets/")) continue;
			const size = dir - v.getUint32(p + 42, true) - 30 - v.getUint16(p + 28, true);
			v.setUint32(p + 20, size, true);
			v.setUint32(p + 24, size, true);
		}
		const store = new MediaStore();
		expect(((await refusal(deckFromBytes(file, {}, store))) as DeckError).code).toBe("tooLarge");
		expect(names.filter((n) => store.get(n))).toHaveLength(1);
	});

	it("V01 whoever does not ask for the videos does not unpack them: an embed, the check before a save", async () => {
		const bomb = withVideo({ name: `assets/${V1}`, packed: zerosPacked(40), method: 8, declared: 100 });
		expect(elementsOf(await deckFromBytes(bomb, { totalMax: 8 * MIB }))[0]?.media).toBe(V1);
	});
});

describe("V01 a name that is none", () => {
	const wrong: [string, unknown][] = [
		["a path", `assets/${V1}`], ["a way out", `../${V1}`], ["a way out further in", "../../deck.json"], ["a web address", `https://example.invalid/${V1}`],
		["an object", { name: V1 }], ["a list", [V1]], ["a number", 7], ["null", null], ["a very long text", `${"a".repeat(1_000_000)}.mp4`],
		["an ending nobody knows", "3f2a91c0d4e5b677.exe"], ["a picture", "3f2a91c0d4e5b677.png"], ["capitals", "3F2A91C0D4E5B677.MP4"], ["a line break", `${V1}\n`], ["nothing", ""], ["a name of another kind", "__proto__"],
	];
	it.each(wrong)("V01 %s is dropped, nothing but the video's own file is read, and the deck is saved", async (_what, media) => {
		const asked: string[] = [];
		const store = { put: (name: string) => (asked.push(name), Promise.resolve(name)) };
		const json = enc(JSON.stringify(deckOf([video("a", media), text("t")])));
		const file = rawZip([MIMETYPE, storedEntry("deck.json", json), storedEntry(`assets/${V1}`, A), storedEntry("assets/3f2a91c0d4e5b677.exe", A), storedEntry("assets/3f2a91c0d4e5b677.png", A)]);
		const raw = await deckFromBytes(file, {}, store);
		expect(asked).toEqual([]);
		expect(mediaNames(raw)).toEqual([]);
		const { deck } = normalizeDeck(raw);
		expect("media" in (elementsOf(deck)[0] as Rec)).toBe(false);
		expect(videosIn(await deckToBytes(raw as object, { media: await storeOf({ [V1]: A }) }))).toEqual({});
	});

	it("V01 the name stays out of src, and a connected video has none", () => {
		const { deck } = normalizeDeck(deckOf([video("a", V1, { src: { name: "a.mp4", media: V1, data: "x" } }), video("b", V2, { mode: "online", embed: "https://youtu.be/abcdefghijk" })]));
		const [a, b] = elementsOf(deck);
		expect(a?.media).toBe(V1);
		expect(Object.keys(a?.src as Rec)).toEqual(["name", "durationSec", "natW", "natH"]);
		expect("media" in (b as Rec)).toBe(false);
	});

	it("V01 pages, elements and masters of the wrong kind have no videos and are no error", () => {
		for (const bad of [null, 5, "x", {}, { pages: 3 }, { pages: [null, { elements: "x" }, { elements: [null, 4, { type: "image", media: V1 }] }], master: 7 }]) expect(mediaNames(bad)).toEqual([]);
	});
});
