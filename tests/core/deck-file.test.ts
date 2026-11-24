import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { assetHash, dataUrlDecode } from "../../src/core/io/asset";
import { DECK_MIME, deckFromBytes, deckToBytes } from "../../src/core/io/container";
import { DeckError } from "../../src/core/model/errors";
import { normalizeDeck } from "../../src/core/model/normalize";

// F01: save and reopen must be lossless, including fields that are not `data:` URLs.
// A deck is opened (read + normalized), saved, opened again and saved again. The second open must
// equal the first, the second save must be byte-identical to the first, and image / cover /
// background values that are not `data:` URLs must come back exactly as they were read.

type Rec = Record<string, unknown>;

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG = `data:image/png;base64,${PNG_B64}`;
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
// Content hashes computed with the reference implementation's assetHash() (float64 multiply).
const PNG_NAME = "94b336c0589fd8e8.png";
const GIF_NAME = "ce167a518dba1df3.gif";

const NOT_DATA = {
	relative: "img/photo 1.png",
	http: "https://example.com/a.png?x=1&y=2",
	cover: "covers/clip.jpg",
	bg: "http://example.com/bg.jpg",
	odd: "notdata",
	script: " javascript:alert(1)",
};

const box = (id: string, extra: Rec): Rec => ({ id, x: 10, y: 10, w: 100, h: 80, ...extra });

function sampleDeck(): Rec {
	return {
		format: "deckjson",
		version: 1,
		master: { on: true, elements: [box("logo", { type: "image", dataUrl: GIF, natW: 1, natH: 1 })] },
		pages: [
			{
				id: "p1",
				bgImage: NOT_DATA.bg,
				elements: [
					box("i1", { type: "image", dataUrl: NOT_DATA.relative, natW: 4, natH: 3 }),
					box("i2", { type: "image", dataUrl: NOT_DATA.http, natW: 4, natH: 3 }),
					box("i3", { type: "image", dataUrl: PNG, natW: 1, natH: 1 }),
					box("v1", { type: "video", cover: NOT_DATA.cover, src: { name: "clip.mp4" } }),
					box("v2", { type: "video", cover: PNG, src: { name: "clip2.mp4" } }),
					box("t1", { type: "text", text: "hello", dataUrl: NOT_DATA.odd }),
				],
			},
			{ id: "p2", bgImage: PNG, elements: [box("v3", { type: "video", cover: NOT_DATA.script })] },
			{ id: "p3", bgImage: NOT_DATA.script, elements: [] },
		],
	};
}

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const open = async (bytes: Uint8Array | ArrayBuffer): Promise<Rec> =>
	normalizeDeck(await deckFromBytes(bytes), { newId: () => "fixed" }).deck as unknown as Rec;

function pages(d: Rec): Rec[] {
	return d.pages as Rec[];
}
function elementOf(d: Rec, page: number, id: string): Rec {
	const el = ((pages(d)[page] as Rec).elements as Rec[]).find((e) => e.id === id);
	if (!el) throw new Error(`no element ${id}`);
	return el;
}

/** Asset file entries (folder entries left out). */
function assetFiles(zip: JSZip): string[] {
	return Object.keys(zip.files).filter((n) => n.startsWith("assets/") && !zip.files[n]?.dir);
}

async function zipJson(bytes: Uint8Array): Promise<{ zip: JSZip; json: Rec }> {
	const zip = await JSZip.loadAsync(bytes);
	const text = await zip.file("deck.json")?.async("string");
	return { zip, json: JSON.parse(text ?? "null") as Rec };
}

/** Builds a container the way the reference implementation writes one. */
async function referenceContainer(deck: Rec, assets: Record<string, string>, mime = DECK_MIME): Promise<Uint8Array> {
	const zip = new JSZip();
	zip.file("mimetype", mime, { compression: "STORE" });
	zip.file("deck.json", JSON.stringify(deck, null, 1), { compression: "DEFLATE" });
	for (const [name, b64] of Object.entries(assets)) zip.file(`assets/${name}`, b64, { base64: true, compression: "STORE" });
	return zip.generateAsync({ type: "uint8array" });
}

async function codeOf(p: Promise<unknown>): Promise<string> {
	try {
		await p;
	} catch (e) {
		return e instanceof DeckError ? e.code : `not a DeckError: ${String(e)}`;
	}
	return "no error";
}

describe("F01 save and reopen", () => {
	it("F01 a plain JSON deck saved and reopened keeps every field, including non-data: values", async () => {
		const first = await open(utf8(JSON.stringify(sampleDeck(), null, 2)));
		const saved = await deckToBytes(first);
		const second = await open(saved);
		expect(second).toEqual(first);
		expect(await deckToBytes(second)).toEqual(saved);

		for (const d of [first, second]) {
			expect(pages(d)[0]?.bgImage).toBe(NOT_DATA.bg);
			expect(elementOf(d, 0, "i1").dataUrl).toBe(NOT_DATA.relative);
			expect(elementOf(d, 0, "i2").dataUrl).toBe(NOT_DATA.http);
			expect(elementOf(d, 0, "i3").dataUrl).toBe(PNG);
			expect(elementOf(d, 0, "v1").cover).toBe(NOT_DATA.cover);
			expect(elementOf(d, 0, "v2").cover).toBe(PNG);
			expect(elementOf(d, 0, "t1").dataUrl).toBe(NOT_DATA.odd);
			expect(pages(d)[1]?.bgImage).toBe(PNG);
			expect(elementOf(d, 1, "v3").cover).toBe(NOT_DATA.script);
			expect(pages(d)[2]?.bgImage).toBe(NOT_DATA.script);
			expect(((d.master as Rec).elements as Rec[])[0]?.dataUrl).toBe(GIF);
		}
	});

	it("F01 data: URLs go to assets/ by content hash and other values stay in deck.json as written", async () => {
		const saved = await deckToBytes(await open(utf8(JSON.stringify(sampleDeck()))));
		const { zip, json } = await zipJson(saved);
		const names = Object.keys(zip.files);
		expect(names[0]).toBe("mimetype");
		expect(await zip.file("mimetype")?.async("string")).toBe(DECK_MIME);
		expect(assetFiles(zip).sort()).toEqual([`assets/${GIF_NAME}`, `assets/${PNG_NAME}`].sort());
		expect(await zip.file(`assets/${PNG_NAME}`)?.async("base64")).toBe(PNG_B64);
		expect(json.assetMode).toBe("ref");
		expect(pages(json)[0]?.bgImage).toBe(NOT_DATA.bg);
		expect(pages(json)[1]?.bgImage).toBe(PNG_NAME);
		expect(elementOf(json, 0, "i1").dataUrl).toBe(NOT_DATA.relative);
		expect(elementOf(json, 0, "i2").dataUrl).toBe(NOT_DATA.http);
		expect(elementOf(json, 0, "i3").dataUrl).toBe(PNG_NAME);
		expect(elementOf(json, 0, "v1").cover).toBe(NOT_DATA.cover);
		expect(elementOf(json, 0, "v2").cover).toBe(PNG_NAME);
		expect(elementOf(json, 0, "t1").dataUrl).toBe(NOT_DATA.odd);
		expect(((json.master as Rec).elements as Rec[])[0]?.dataUrl).toBe(GIF_NAME);
	});

	it("F01 saving does not change the deck it is given and stamps the generator only when asked", async () => {
		const deck = await open(utf8(JSON.stringify(sampleDeck())));
		const before = JSON.stringify(deck);
		const stamped = await deckToBytes(deck, { generator: "Test 1.0" });
		expect(JSON.stringify(deck)).toBe(before);
		expect((await zipJson(stamped)).json.generator).toBe("Test 1.0");
		expect((await zipJson(await deckToBytes(deck))).json.generator).toBeUndefined();
		expect(await deckToBytes(await open(stamped), { generator: "Test 1.0" })).toEqual(stamped);
	});

	it("F01 data: URLs that would not come back byte-identical stay inline", async () => {
		const kept = [
			"data:image/jpg;base64,YWJj", // MIME without an extension mapping: would come back as octet-stream
			"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>", // not base64
			"data:image/png;base64,YWJ=", // non-zero padding bits would be dropped by re-encoding
			"data:image/png;base64,YW Jj", // whitespace
			"data:image/png;name=a.png;base64,YWJj", // MIME parameters
			"data:image/PNG;base64,YWJj", // upper-case MIME
			"data:text/html;base64,YWJj",
		];
		const deck = { pages: [{ id: "p1", elements: kept.map((v, i) => box(`i${i}`, { type: "image", dataUrl: v })) }] };
		const first = await open(utf8(JSON.stringify(deck)));
		const saved = await deckToBytes(first);
		const { zip, json } = await zipJson(saved);
		expect(assetFiles(zip)).toEqual([]);
		expect(((pages(json)[0] as Rec).elements as Rec[]).map((e) => e.dataUrl)).toEqual(kept);
		expect(await open(saved)).toEqual(first);
	});

	it("F01 a value that looks like an asset name is saved inline so reopening does not look it up", async () => {
		const deck = {
			pages: [
				{
					id: "p1",
					elements: [box("a", { type: "image", dataUrl: "0123456789abcdef.png" }), box("b", { type: "image", dataUrl: PNG })],
				},
			],
		};
		const first = await open(utf8(JSON.stringify(deck)));
		const saved = await deckToBytes(first);
		const { zip, json } = await zipJson(saved);
		expect(json.assetMode).toBeUndefined();
		expect(assetFiles(zip)).toEqual([]);
		expect(await open(saved)).toEqual(first);
		expect(elementOf(first, 0, "a").dataUrl).toBe("0123456789abcdef.png");
	});
});

describe("F01 opening containers written by the reference implementation", () => {
	const refDeck = (): Rec => ({
		format: "deckjson",
		assetMode: "ref",
		generator: "DeckJSON 0.3.2",
		master: { on: true, elements: [box("logo", { type: "image", dataUrl: GIF_NAME })] },
		pages: [
			{
				id: "p1",
				bgImage: PNG_NAME,
				elements: [
					box("i1", { type: "image", dataUrl: PNG_NAME }),
					box("i2", { type: "image", dataUrl: "3852a5a0257fe9d6.jpeg" }),
					box("v1", { type: "video", cover: GIF_NAME }),
					box("x1", { type: "future-thing", dataUrl: "notdata", cover: NOT_DATA.http }),
				],
			},
		],
	});
	const ASSETS = { [PNG_NAME]: PNG_B64, [GIF_NAME]: GIF.split(",")[1] ?? "", "3852a5a0257fe9d6.jpeg": "YWJj" };

	it("F01 asset names are restored to data: URLs and other values are left alone", async () => {
		const raw = (await deckFromBytes(await referenceContainer(refDeck(), ASSETS))) as Rec;
		expect(raw.assetMode).toBeUndefined();
		expect(raw.generator).toBe("DeckJSON 0.3.2");
		expect(pages(raw)[0]?.bgImage).toBe(PNG);
		expect(elementOf(raw, 0, "i1").dataUrl).toBe(PNG);
		expect(elementOf(raw, 0, "i2").dataUrl).toBe("data:image/jpeg;base64,YWJj");
		expect(elementOf(raw, 0, "v1").cover).toBe(GIF);
		expect(elementOf(raw, 0, "x1")).toMatchObject({ dataUrl: "notdata", cover: NOT_DATA.http });
		expect(((raw.master as Rec).elements as Rec[])[0]?.dataUrl).toBe(GIF);
	});

	it("F01 a reference container reopened and saved twice gives the same bytes", async () => {
		const first = await open(await referenceContainer(refDeck(), ASSETS));
		const saved = await deckToBytes(first);
		expect(await open(saved)).toEqual(first);
		expect(await deckToBytes(await open(saved))).toEqual(saved);
	});

	it("F01 plain JSON input is read as text, from a Uint8Array or an ArrayBuffer, with or without a BOM", async () => {
		const text = JSON.stringify(sampleDeck());
		const fromView = await deckFromBytes(utf8(text));
		expect(await deckFromBytes(utf8(text).buffer as ArrayBuffer)).toEqual(fromView);
		expect(await deckFromBytes(utf8(`\uFEFF${text}`))).toEqual(fromView);
		expect(fromView).toEqual(JSON.parse(text));
	});

	it("F01 a missing asset is an error, not a silently missing picture", async () => {
		const assets: Record<string, string> = { ...ASSETS };
		delete assets[GIF_NAME];
		expect(await codeOf(deckFromBytes(await referenceContainer(refDeck(), assets)))).toBe("missingAsset");
	});

	it("F01 other formats that share the .deck extension are refused with the reason", async () => {
		expect(await codeOf(deckFromBytes(await referenceContainer(refDeck(), ASSETS, "application/x-other")))).toBe("foreignDeck");
		const zipOf = async (files: Record<string, string>): Promise<Uint8Array> => {
			const zip = new JSZip();
			for (const [n, v] of Object.entries(files)) zip.file(n, v);
			return zip.generateAsync({ type: "uint8array" });
		};
		expect(await codeOf(deckFromBytes(await zipOf({ "manifest.json": "{}" })))).toBe("manifestJson");
		expect(await codeOf(deckFromBytes(await zipOf({ "x.txt": "x" })))).toBe("notContainer");
		expect(await codeOf(deckFromBytes(await zipOf({ "deck.json": '{"entry":"index.html"}' })))).toBe("openDeck");
	});
});

describe("F01 asset helpers", () => {
	it("F01 assetHash matches the reference implementation, float64 rounding included", () => {
		const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
		expect(assetHash(new Uint8Array(0))).toBe("811c9dc59e3779b9");
		expect(assetHash(enc("abc"))).toBe("3852a5a0257fe9d6");
		expect(assetHash(enc("DeckJSON asset"))).toBe("40fff64403ec09e0");
		expect(assetHash(Uint8Array.from({ length: 256 }, (_, i) => i))).toBe("a1249dc0d177bb89");
	});

	it("F01 dataUrlDecode returns the bytes and extension of base64 data: URLs only", () => {
		const png = dataUrlDecode(PNG);
		expect(png?.ext).toBe("png");
		expect(png && assetHash(png.bytes)).toBe(PNG_NAME.split(".")[0]);
		expect(dataUrlDecode("data:image/jpeg;base64,YWJj")).toEqual({ bytes: new Uint8Array([97, 98, 99]), ext: "jpg" });
		expect(dataUrlDecode("data:application/x-thing;base64,YWJj")?.ext).toBe("bin");
		expect(dataUrlDecode("data:image/svg+xml;utf8,<svg/>")).toBeNull();
		expect(dataUrlDecode("data:image/png;base64,Y!Jj")).toBeNull();
		expect(dataUrlDecode("img/a.png")).toBeNull();
	});
});
