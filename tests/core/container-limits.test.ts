import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DECK_JSON_MAX_BYTES, DECK_MIME, deckFromBytes, deckToBytes, OPEN_MAX_BYTES } from "../../src/core/io/container";
import { DeckError } from "../../src/core/model/errors";
import { MERGE_MAX_BYTES } from "../../src/core/model/merge";
import { deflatedEntry, MIB, rawZip, storedEntry, zerosPacked } from "./zip-bomb";

// F04: opening a .deck stops at a ceiling on what it unpacks. deckFromBytes() is the one way in for
// opening, restoring a working copy, the embed and the merge, so this is checked here.

type Rec = Record<string, unknown>;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const img = (id: string, dataUrl: string): Rec => ({ id, type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl });
const deckWith = (...els: Rec[]): Rec => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: els }] });
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const MIMETYPE = storedEntry("mimetype", enc(DECK_MIME));
const SMALL_JSON = enc(JSON.stringify(deckWith()));

const refused = async (p: Promise<unknown>): Promise<DeckError> => {
	const e = await p.then(
		() => null,
		(err: unknown) => err,
	);
	expect(e).toBeInstanceOf(DeckError);
	return e as DeckError;
};

/** A .deck whose deck.json is `json` padded with spaces to exactly `size` bytes, deflated. */
async function padded(json: string, size: number): Promise<Uint8Array> {
	const zip = new JSZip();
	zip.file("mimetype", DECK_MIME, { compression: "STORE" });
	zip.file("deck.json", json + " ".repeat(size - json.length), { compression: "DEFLATE" });
	return zip.generateAsync({ type: "uint8array" });
}

describe("F04 the ceilings", () => {
	it("F04 deck.json may unpack to 64 MiB; everything one open unpacks to 256 MiB, as much as a merge reads from a file", () => {
		expect(DECK_JSON_MAX_BYTES).toBe(64 * MIB);
		expect(OPEN_MAX_BYTES).toBe(256 * MIB);
		expect(OPEN_MAX_BYTES).toBe(MERGE_MAX_BYTES);
	});
});

describe("F04 deck.json that unpacks to too much", () => {
	it("F04 a deck.json that unpacks to 80 MiB is refused with a message that says the ceiling, and nothing is opened", async () => {
		const bomb = rawZip([MIMETYPE, { name: "deck.json", packed: zerosPacked(80), method: 8, declared: 80 * MIB }]);
		expect(bomb.length).toBeLessThan(MIB);
		const err = await refused(deckFromBytes(bomb));
		expect(err.code).toBe("tooLarge");
		expect(err.params).toEqual(["64 MiB"]);
		expect(err.message).toContain("more than 64 MiB");
	});

	it("F04 the size the zip declares is not believed: 100 bytes declared, 80 MiB inside, is refused the same way", async () => {
		const lie = rawZip([MIMETYPE, { name: "deck.json", packed: zerosPacked(80), method: 8, declared: 100 }]);
		expect((await refused(deckFromBytes(lie))).code).toBe("tooLarge");
	});

	it("F04 the ceiling is the one given: a deck.json of exactly that many bytes opens, one byte more is refused", async () => {
		const json = JSON.stringify(deckWith());
		const at = 4000;
		const opened = (await deckFromBytes(await padded(json, at), { jsonMax: at })) as Rec;
		expect((opened.pages as unknown[]).length).toBe(1);
		expect((await refused(deckFromBytes(await padded(json, at + 1), { jsonMax: at }))).params).toEqual(["4000 bytes"]);
	});

	it("F04 a deck of ordinary size opens with the ceilings it has by default, pictures and all", async () => {
		const deck = deckWith(img("i1", PNG), img("i2", GIF));
		const opened = (await deckFromBytes(await deckToBytes(deck))) as Rec;
		expect(opened).toEqual(deck);
	});

	it("F04 the mimetype entry is one line: one that unpacks to more than 1 KiB is refused", async () => {
		const bomb = rawZip([{ name: "mimetype", packed: zerosPacked(80), method: 8, declared: 80 * MIB }, storedEntry("deck.json", SMALL_JSON)]);
		const err = await refused(deckFromBytes(bomb));
		expect(err.params).toEqual(["1 KiB"]);
	});
});

describe("F04 pictures count too", () => {
	const NAME = "0123456789abcdef.png";
	const ref = (): Uint8Array => enc(JSON.stringify({ ...deckWith(img("i1", NAME)), assetMode: "ref" }));

	it("F04 a picture entry that unpacks to more than all an open may unpack is refused", async () => {
		const bomb = rawZip([MIMETYPE, storedEntry("deck.json", ref()), { name: `assets/${NAME}`, packed: zerosPacked(80), method: 8, declared: 80 * MIB }]);
		const err = await refused(deckFromBytes(bomb, { totalMax: 16 * MIB }));
		expect(err.params).toEqual(["16 MiB"]);
	});

	it("F04 deck.json and the pictures are counted together: each under the ceiling, the sum over, is refused", async () => {
		const picture = new Uint8Array(1000);
		const bytes = rawZip([MIMETYPE, storedEntry("deck.json", ref()), storedEntry(`assets/${NAME}`, picture)]);
		const total = ref().length + picture.length;
		const opened = (await deckFromBytes(bytes, { totalMax: total })) as Rec;
		const holder = ((opened.pages as Rec[])[0]?.elements as Rec[])[0];
		expect(String(holder?.dataUrl).startsWith("data:image/png;base64,")).toBe(true);
		const err = await refused(deckFromBytes(bytes, { totalMax: total - 1 }));
		expect(err.params).toEqual([`${String(total - 1)} bytes`]);
	});

	it("F04 a picture is read once however many elements use it", async () => {
		const picture = new Uint8Array(1000);
		const two = enc(JSON.stringify({ ...deckWith(img("i1", NAME), img("i2", NAME)), assetMode: "ref" }));
		const bytes = rawZip([MIMETYPE, storedEntry("deck.json", two), storedEntry(`assets/${NAME}`, picture)]);
		await deckFromBytes(bytes, { totalMax: two.length + picture.length });
	});
});

describe("F04 plain JSON", () => {
	it("F04 a plain-JSON deck over the ceiling is refused before it is parsed, one at the ceiling opens", async () => {
		const text = JSON.stringify(deckWith());
		const bytes = enc(text);
		expect(((await deckFromBytes(bytes, { totalMax: bytes.length })) as Rec).format).toBe("deckjson");
		const err = await refused(deckFromBytes(bytes, { totalMax: bytes.length - 1 }));
		expect(err.code).toBe("tooLarge");
	});

	it("F04 broken JSON under the ceiling is still the parser's own error", async () => {
		await expect(deckFromBytes(enc("{not json"))).rejects.toBeInstanceOf(SyntaxError);
		const zipped = rawZip([MIMETYPE, deflatedEntry("deck.json", enc("{not json"))]);
		await expect(deckFromBytes(zipped)).rejects.toBeInstanceOf(SyntaxError);
	});
});
