import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { assetHash, dataUrlDecode } from "../../src/core/io/asset";
import { DECK_MIME, deckFromBytes, deckToBytes, dehydrate, hydrate } from "../../src/core/io/container";
import { DeckError } from "../../src/core/model/errors";
import { zipEntries } from "./zip-entries";

// F01: the container written on save and read on open. deck-file.test.ts covers the round trips;
// these check the file layout, the order of entries and the way odd input is told apart.

type Rec = Record<string, unknown>;

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const name = (url: string): string => {
	const d = dataUrlDecode(url);
	if (!d) throw new Error("not a data URL");
	return `${assetHash(d.bytes)}.${d.ext}`;
};
const img = (id: string, dataUrl: string): Rec => ({ id, type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl });
const deckWith = (...els: Rec[]): Rec => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: els }] });

async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
	const zip = new JSZip();
	for (const [n, v] of Object.entries(files)) zip.file(n, v);
	return zip.generateAsync({ type: "uint8array" });
}
async function jsonOf(bytes: Uint8Array): Promise<Rec> {
	return JSON.parse((await (await JSZip.loadAsync(bytes)).file("deck.json")?.async("string")) ?? "null") as Rec;
}

describe("F01 container layout", () => {
	it("F01 the file starts with an uncompressed mimetype entry that can be read at a fixed offset", async () => {
		const bytes = await deckToBytes(deckWith(img("i1", PNG)));
		expect(DECK_MIME).toBe("application/vnd.deckjson.deck");
		const text = new TextDecoder().decode(bytes.subarray(0, 38 + DECK_MIME.length));
		expect(text.slice(0, 4)).toBe("PK\x03\x04");
		expect(text.slice(30)).toBe(`mimetype${DECK_MIME}`);
		const first = zipEntries(bytes)[0];
		expect(first?.name).toBe("mimetype");
		expect(first?.method).toBe(0);
		expect(first?.offset).toBe(0);
	});

	it("F01 entries come in the order mimetype, deck.json, assets/ folder, asset files; text is deflated, images are stored", async () => {
		const bytes = await deckToBytes(deckWith(img("i1", PNG), img("i2", GIF)));
		const e = zipEntries(bytes);
		expect(e.map((x) => x.name)).toEqual(["mimetype", "deck.json", "assets/", `assets/${name(PNG)}`, `assets/${name(GIF)}`]);
		expect(e.map((x) => x.method)).toEqual([0, 8, 0, 0, 0]);
	});

	it("F01 every entry, the folder included, carries the fixed 1980-01-01 timestamp whatever the local time", async () => {
		const bytes = await deckToBytes(deckWith(img("i1", PNG)));
		for (const x of zipEntries(bytes)) {
			expect([x.name, x.dosDate, x.dosTime]).toEqual([x.name, 0x0021, 0]);
		}
	});

	it("F01 the assets folder is a real directory entry", async () => {
		const zip = await JSZip.loadAsync(await deckToBytes(deckWith(img("i1", PNG))));
		expect(zip.files["assets/"]?.dir).toBe(true);
		expect(zipEntries(await deckToBytes(deckWith(img("i1", PNG)))).find((x) => x.name === "assets/")?.size).toBe(0);
	});

	it("F01 a deck with no image to move gets no assets folder and no assetMode", async () => {
		const plain = await deckToBytes(deckWith({ id: "t1", type: "text", x: 0, y: 0, w: 10, h: 10, text: "hi" }));
		expect(zipEntries(plain).map((x) => x.name)).toEqual(["mimetype", "deck.json"]);
		expect(await jsonOf(plain)).not.toHaveProperty("assetMode");
		// An inline image that would not read back identically is not moved either.
		const odd = await deckToBytes(deckWith(img("i1", PNG.replace("image/png", "IMAGE/png")), img("i2", "img/a.png")));
		expect(zipEntries(odd).map((x) => x.name)).toEqual(["mimetype", "deck.json"]);
		expect(await jsonOf(odd)).not.toHaveProperty("assetMode");
	});

	it("F01 a deck with moved images is marked assetMode ref and stores file names", async () => {
		const json = await jsonOf(await deckToBytes(deckWith(img("i1", PNG))));
		expect(json.assetMode).toBe("ref");
		expect((((json.pages as Rec[])[0] as Rec).elements as Rec[])[0]?.dataUrl).toBe(name(PNG));
	});

	it("F01 an assetMode already in the deck is replaced by what this save actually did", () => {
		const d = dehydrate({ ...deckWith(img("i1", "img/a.png")), assetMode: "ref" });
		expect(d.deck).not.toHaveProperty("assetMode");
		expect(d.assets.size).toBe(0);
	});
});

describe("F01 telling file types apart by their first bytes", () => {
	const kind = async (bytes: number[]): Promise<string> => {
		try {
			await deckFromBytes(new Uint8Array(bytes));
		} catch (e) {
			return e instanceof SyntaxError ? "json" : "zip";
		}
		return "ok";
	};

	it("F01 only the two bytes P and K make a file a zip; anything shorter or different is read as JSON", async () => {
		expect(await kind([0x50, 0x4b])).toBe("zip");
		expect(await kind([0x50, 0x4b, 0x03, 0x04])).toBe("zip");
		expect(await kind([0x41, 0x4b])).toBe("json");
		expect(await kind([0x50, 0x41])).toBe("json");
		expect(await kind([0x50])).toBe("json");
		expect(await kind([])).toBe("json");
		expect(await kind([0x7b, 0x7d])).toBe("ok");
	});
});

describe("F01 reading deck.json out of a container", () => {
	const open = async (deck: string, extra: Record<string, string> = {}): Promise<unknown> =>
		deckFromBytes(await zipOf({ mimetype: DECK_MIME, "deck.json": deck, ...extra }));
	const codeOf = async (p: Promise<unknown>): Promise<string> => {
		try {
			await p;
		} catch (e) {
			return e instanceof DeckError ? e.code : `not a DeckError: ${String(e)}`;
		}
		return "no error";
	};

	it("F01 the mimetype may end with a line break or be empty", async () => {
		const json = '{"pages":[]}';
		expect(await deckFromBytes(await zipOf({ mimetype: `${DECK_MIME}\n`, "deck.json": json }))).toEqual({ pages: [] });
		expect(await deckFromBytes(await zipOf({ mimetype: ` \r\n${DECK_MIME} \n`, "deck.json": json }))).toEqual({ pages: [] });
		expect(await deckFromBytes(await zipOf({ mimetype: "", "deck.json": json }))).toEqual({ pages: [] });
		expect(await codeOf(deckFromBytes(await zipOf({ mimetype: `${DECK_MIME}x`, "deck.json": json })))).toBe("foreignDeck");
	});

	it("F01 a foreign mimetype is reported with its text", async () => {
		try {
			await deckFromBytes(await zipOf({ mimetype: "application/x-other\n", "deck.json": "{}" }));
			expect.unreachable();
		} catch (e) {
			expect(e).toBeInstanceOf(DeckError);
			expect((e as DeckError).params).toEqual(["application/x-other"]);
		}
	});

	it("F01 only a manifest that points at an entry page is an OpenDeck file; a deck without pages or with both is not", async () => {
		expect(await codeOf(open('{"entry":"index.html"}'))).toBe("openDeck");
		expect(await open('{"format":"deckjson","version":1}')).toEqual({ format: "deckjson", version: 1 });
		expect(await open('{"pages":[],"entry":"index.html"}')).toEqual({ pages: [], entry: "index.html" });
		expect(await open('{"entry":5}')).toEqual({ entry: 5 });
		expect(await open('{"pages":{},"entry":"index.html"}').catch((e: unknown) => (e as DeckError).code)).toBe("openDeck");
		try {
			await open('{"entry":"start.html"}');
			expect.unreachable();
		} catch (e) {
			expect((e as DeckError).params).toEqual(["start.html"]);
		}
	});

	it("F01 deck.json that is not an object is handed back as it is", async () => {
		expect(await open("null")).toBeNull();
		expect(await open("5")).toBe(5);
		expect(await open('"text"')).toBe("text");
		expect(await open("[1,2]")).toEqual([1, 2]);
	});
});

describe("F01 putting asset files back", () => {
	const REF = "0123456789abcdef.png";
	const refDeck = (...urls: string[]): Rec => ({
		assetMode: "ref",
		pages: [{ id: "p1", elements: urls.map((u, i) => ({ id: `i${i}`, type: "image", dataUrl: u })) }],
	});
	const urls = (d: Rec): unknown[] => ((d.pages as Rec[])[0]?.elements as Rec[]).map((e) => e.dataUrl);

	it("F01 each file is read once however many fields use it, and data: URLs already inline are not looked up", async () => {
		const asked: string[] = [];
		const out = await hydrate(refDeck(REF, REF, PNG, "other/path.png", REF), async (n) => {
			asked.push(n);
			return n === REF ? "YWJj" : null;
		});
		expect(asked).toEqual([REF, "other/path.png"]);
		expect(urls(out)).toEqual(["data:image/png;base64,YWJj", "data:image/png;base64,YWJj", PNG, "other/path.png", "data:image/png;base64,YWJj"]);
		expect(out).not.toHaveProperty("assetMode");
	});

	it("F01 a file that looks like an asset name but is absent is an error that names the file inside the container", async () => {
		try {
			await hydrate(refDeck(REF), async () => null);
			expect.unreachable();
		} catch (e) {
			expect(e).toBeInstanceOf(DeckError);
			expect((e as DeckError).code).toBe("missingAsset");
			expect((e as DeckError).params).toEqual([`assets/${REF}`]);
		}
	});

	it("F01 a deck without assetMode ref is left alone and its reader is never called", async () => {
		const deck = { pages: [{ elements: [{ dataUrl: REF }] }] };
		const out = await hydrate(deck, async () => {
			throw new Error("must not be called");
		});
		expect(out).toBe(deck);
		expect(urls(out)).toEqual([REF]);
	});
});
