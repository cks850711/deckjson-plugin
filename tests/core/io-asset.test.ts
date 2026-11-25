import { describe, expect, it } from "vitest";
import { ASSET_DIR, EXT2MIME, MIME2EXT, assetDataUrl, assetHash, assetSlots, canonicalAsset, dataUrlDecode, mimeOfName, sameBytes } from "../../src/core/io/asset";

// F01: how image bytes are named, recognised and collected when a .deck is saved and opened.

type Rec = Record<string, unknown>;
const B64 = "YWJj"; // "abc"

describe("F01 asset names and types", () => {
	it("F01 file names map to the MIME type they are read back as, whatever the case", () => {
		const cases: [string, string][] = [
			["a.png", "image/png"],
			["a.jpg", "image/jpeg"],
			["a.jpeg", "image/jpeg"],
			["a.gif", "image/gif"],
			["a.webp", "image/webp"],
			["a.svg", "image/svg+xml"],
			["a.bmp", "image/bmp"],
			["A.PNG", "image/png"],
			["0123456789abcdef-1.Jpg", "image/jpeg"],
			["archive.tar.gif", "image/gif"],
		];
		for (const [name, mime] of cases) expect(mimeOfName(name), name).toBe(mime);
		expect(mimeOfName("a.bin")).toBe("application/octet-stream");
		expect(mimeOfName("a.constructor")).toBe("application/octet-stream");
		expect(mimeOfName("a.")).toBe("application/octet-stream");
	});

	it("F01 each supported image type has the same extension in both directions", () => {
		expect(MIME2EXT).toEqual({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg", "image/bmp": "bmp" });
		for (const [mime, ext] of Object.entries(MIME2EXT)) expect(EXT2MIME[ext]).toBe(mime);
		expect(Object.keys(EXT2MIME).sort()).toEqual(["bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"]);
		expect(ASSET_DIR).toBe("assets/");
	});

	it("F01 assetDataUrl rebuilds the data: URL from a file name and its base64", () => {
		expect(assetDataUrl("x.webp", B64)).toBe(`data:image/webp;base64,${B64}`);
		expect(assetDataUrl("x.unknown", B64)).toBe(`data:application/octet-stream;base64,${B64}`);
	});

	it("F01 asset hashes are always 16 lower-case hex digits, leading zeros kept", () => {
		let leading = 0;
		for (let a = 0; a < 256; a++) {
			for (const bytes of [new Uint8Array([a]), new Uint8Array([a, 7]), new Uint8Array([3, a, 200])]) {
				const h = assetHash(bytes);
				expect(h).toMatch(/^[0-9a-f]{16}$/);
				if (h.startsWith("0") || h.slice(8).startsWith("0")) leading++;
			}
		}
		// The check above only means something if some of the hashes did need padding.
		expect(leading).toBeGreaterThan(10);
	});

	it("F01 equal bytes are the same bytes; a difference in length or in any position is not", () => {
		expect(sameBytes(new Uint8Array(0), new Uint8Array(0))).toBe(true);
		expect(sameBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
		expect(sameBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2]))).toBe(false);
		expect(sameBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
		expect(sameBytes(new Uint8Array([9, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(false);
		expect(sameBytes(new Uint8Array([1, 9, 3]), new Uint8Array([1, 2, 3]))).toBe(false);
		expect(sameBytes(new Uint8Array([1, 2, 9]), new Uint8Array([1, 2, 3]))).toBe(false);
	});
});

describe("F01 data: URL recognition", () => {
	it("F01 only a string that starts with data: and ends its parameters with ;base64 is decoded", () => {
		expect(dataUrlDecode(`data:image/png;base64,${B64}`)?.ext).toBe("png");
		expect(dataUrlDecode(`data:image/png;BASE64,${B64}`)?.ext).toBe("png");
		expect(dataUrlDecode(`data:image/png;charset=x;base64,${B64}`)).toEqual({ bytes: new Uint8Array([97, 98, 99]), ext: "png" });
		expect(dataUrlDecode(`data:;base64,${B64}`)?.ext).toBe("bin");
		expect(dataUrlDecode(`data:image/x-unknown;base64,${B64}`)?.ext).toBe("bin");
		expect(dataUrlDecode(`data:IMAGE/PNG;base64,${B64}`)?.ext).toBe("bin");
		for (const bad of [
			` data:image/png;base64,${B64}`,
			`xdata:image/png;base64,${B64}`,
			`data:image/png;base64x,${B64}`,
			`data:image/png;base64;charset=x,${B64}`,
			`data:image/png,${B64}`,
			`data:image/png;base64${B64}`,
			"data:image/png;base64,YW!j",
			"data:image/png;base64,YWJ",
			"",
			"png;base64,YWJj",
		]) {
			expect(dataUrlDecode(bad), bad).toBeNull();
		}
	});

	it("F01 canonicalAsset accepts exactly the data: URLs that read back as the same string", () => {
		const ok = `data:image/png;base64,${B64}`;
		expect(canonicalAsset(ok)).toEqual({ bytes: new Uint8Array([97, 98, 99]), ext: "png" });
		for (const odd of [
			`data:image/png;charset=x;base64,${B64}`, // MIME parameter
			`data:IMAGE/png;base64,${B64}`, // upper case type
			`data:application/x-thing;base64,${B64}`, // no extension for the type
			"data:image/png;base64,YR==", // non-zero padding bits
			"data:image/svg+xml;utf8,<svg/>",
			"img/a.png",
		]) {
			expect(canonicalAsset(odd), odd).toBeNull();
		}
	});
});

describe("F01 which fields carry image bytes", () => {
	it("F01 page backgrounds, image data, video covers and master elements are collected, in that order", () => {
		const deck: Rec = {
			master: { elements: [{ dataUrl: "m1", cover: "m2" }] },
			pages: [
				{ bgImage: "b1", elements: [{ dataUrl: "d1", cover: "c1" }, { cover: "c2" }, { dataUrl: "d3" }] },
				{ bgImage: "b2", elements: [] },
			],
		};
		expect(assetSlots(deck).map((s) => s.holder[s.key])).toEqual(["b1", "d1", "c1", "c2", "d3", "b2", "m1", "m2"]);
		const first = assetSlots(deck)[1];
		expect(first?.key).toBe("dataUrl");
		if (!first) throw new Error("no slot");
		first.holder[first.key] = "changed";
		expect((((deck.pages as Rec[])[0] as Rec).elements as Rec[])[0]?.dataUrl).toBe("changed");
	});

	it("F01 empty or non-string values and other fields are not collected", () => {
		const deck: Rec = {
			pages: [
				{ bgImage: "", elements: [{ dataUrl: "", cover: "" }, { dataUrl: 5, cover: { a: 1 } }, { dataUrl: null, cover: ["x"] }, { text: "t", bgImage: "no", url: "no" }] },
				{ bgImage: 3 },
			],
		};
		expect(assetSlots(deck)).toEqual([]);
	});

	it("F01 missing or malformed pages, elements and master do not stop the collection", () => {
		expect(assetSlots({})).toEqual([]);
		expect(assetSlots({ pages: "x", master: "y" })).toEqual([]);
		expect(assetSlots({ pages: {}, master: { elements: {} } })).toEqual([]);
		expect(assetSlots({ pages: [null, "s", 7, { elements: "no" }, { bgImage: "b" }, { elements: [null, 3, { cover: "c" }] }], master: { on: true } })).toHaveLength(2);
		expect(assetSlots({ pages: [{ elements: [] }], master: null })).toEqual([]);
		expect(assetSlots({ pages: [], master: { elements: [{ dataUrl: "m" }] } })).toHaveLength(1);
	});
});
