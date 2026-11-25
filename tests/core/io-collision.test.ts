import { describe, expect, it, vi } from "vitest";
import { deckFromBytes, deckToBytes, dehydrate } from "../../src/core/io/container";
import { zipEntries } from "./zip-entries";

// F01: two different images must never end up as one file, even when their content hashes agree.
// A real collision cannot be produced on demand, so the hash is replaced by one that always gives the
// same name; everything else is the real code.
vi.mock("../../src/core/io/asset", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../src/core/io/asset")>()),
	assetHash: () => "aaaaaaaaaaaaaaaa",
}));

type Rec = Record<string, unknown>;
const png = (b64: string): string => `data:image/png;base64,${b64}`;
const A = png("YWJj");
const B = png("YWJk");
const C = png("YWJl");
const deck = (...urls: string[]): Rec => ({
	format: "deckjson",
	version: 1,
	pages: [{ id: "p1", elements: urls.map((u, i) => ({ id: `i${i}`, type: "image", x: 0, y: 0, w: 1, h: 1, dataUrl: u })) }],
});
const urlsOf = (d: unknown): unknown[] => (((d as Rec).pages as Rec[])[0]?.elements as Rec[]).map((e) => e.dataUrl);

describe("F01 colliding content hashes", () => {
	it("F01 the second and third different image get numbered names; a repeat shares the first name", () => {
		const out = dehydrate(deck(A, B, A, C, B));
		expect(urlsOf(out.deck)).toEqual(["aaaaaaaaaaaaaaaa.png", "aaaaaaaaaaaaaaaa-1.png", "aaaaaaaaaaaaaaaa.png", "aaaaaaaaaaaaaaaa-2.png", "aaaaaaaaaaaaaaaa-1.png"]);
		expect([...out.assets.keys()]).toEqual(["aaaaaaaaaaaaaaaa.png", "aaaaaaaaaaaaaaaa-1.png", "aaaaaaaaaaaaaaaa-2.png"]);
		expect(out.assets.get("aaaaaaaaaaaaaaaa-1.png")).toEqual(new Uint8Array([97, 98, 100]));
	});

	it("F01 every image comes back as itself after saving and opening", async () => {
		const bytes = await deckToBytes(deck(A, B, C, A));
		expect(zipEntries(bytes).map((e) => e.name)).toEqual(["mimetype", "deck.json", "assets/", "assets/aaaaaaaaaaaaaaaa.png", "assets/aaaaaaaaaaaaaaaa-1.png", "assets/aaaaaaaaaaaaaaaa-2.png"]);
		expect(urlsOf(await deckFromBytes(bytes))).toEqual([A, B, C, A]);
	});
});
