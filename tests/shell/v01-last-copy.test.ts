/* V01, what an independent review found: no save and no removal of a working copy may take the last content of a video
 * that cannot be found or read just now, and no deck gets another deck's video because the two have one name. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { assetHash } from "../../src/core/io/asset";
import { MediaStore } from "../../src/core/io/media-store";
import { asFile } from "../../src/shell/doc-videos";
import { asBuffer, deckOf, fileOf, text, video, videosByElement, type Rec } from "../core/v01-helpers";
import { Plugin, videoFilesIn } from "./v01-rig";

/* Two different videos that really have one name: assetHash() forgets how a long file began once the rest is the same. */
const made = (head: number, tail = 25_000): Uint8Array => {
	let st = 0;
	const next = (): number => {
		st = (st + 0x6d2b79f5) | 0;
		let t = Math.imul(st ^ (st >>> 15), st | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 24) & 255;
	};
	const out = new Uint8Array(16 + tail);
	st = head;
	for (let i = 0; i < 16; i++) out[i] = next();
	st = 1;
	for (let i = 16; i < out.length; i++) out[i] = next();
	return out;
};
const A = made(1136);
const B = made(5691);
const V1 = `${assetHash(A)}.mp4`;
const PATH = "Notes/a.deck";
const OTHER = "Notes/b.deck";
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => undefined);
afterEach(() => void vi.restoreAllMocks());
const has = async (f: { bytes: ArrayBuffer }) => videosByElement(await deckFromBytes(f.bytes), new Uint8Array(f.bytes));
/** Whether the bytes are anywhere: in one of the decks or in the recovery folder. */
const somewhere = async (p: Plugin, want: Uint8Array) => {
	const all = [...p.folder.files.values()].filter((v): v is ArrayBuffer => typeof v !== "string").map((v) => new Uint8Array(v));
	for (const f of p.files.values()) for (const v of Object.values(await has(f))) if (v) all.push(new Uint8Array(v));
	return all.some((v) => v.length === want.length && v.every((x, i) => x === want[i]));
};

it("V01 the two videos are different and have one name", () => {
	expect(A).not.toEqual(B);
	expect(assetHash(B)).toBe(assetHash(A));
});

describe("V01 the video beside the copy cannot be read while the deck is saved", () => {
	it("V01 a video only the recovery folder has is still somewhere after the save", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(PATH, await fileOf(deckOf([text("t")]), {}));
		const tab = await plugin.open(PATH);
		const name = await plugin.media.add(B, "mp4");
		(tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements.push(video("new", name));
		await tab.look();
		expect(videoFilesIn(plugin.folder)).toHaveLength(1);
		plugin.restart();
		plugin.folder.refuse = ".mp4"; // reading fails for now; the file is whole
		const again = await plugin.open(PATH);
		expect(await again.doc.save()).toBe("saved");
		await again.doc.idle();
		plugin.folder.refuse = null;
		expect(await somewhere(plugin, B)).toBe(true);
	});
	it("V01 the same when the deck has another path by then and the copy could not be moved along", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(PATH, await fileOf(deckOf([text("t")]), {}));
		const tab = await plugin.open(PATH);
		const name = await plugin.media.add(B, "mp4");
		(tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements.push(video("new", name));
		await tab.look();
		plugin.restart();
		plugin.folder.refuse = ".mp4";
		const again = await plugin.open(PATH);
		again.deps.path = () => "Notes/renamed.deck";
		await again.type("more");
		plugin.folder.refuse = null;
		expect(await somewhere(plugin, B)).toBe(true);
	});
});

describe("V01 one name for different videos, and a copy that does not say which it means", () => {
	/** b.deck's copy is written but its video is not (the program stopped, or the disk was full). */
	const noVideoBeside = (p: Plugin) => {
		const real = p.folder.writeBinary.bind(p.folder);
		p.folder.writeBinary = (path, data) => (path.includes("/video-") ? Promise.reject(new Error("ENOSPC")) : real(path, data));
	};
	it("V01 restored after another deck with that name was opened: b.deck keeps its own video", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		noVideoBeside(plugin);
		await (await plugin.open(OTHER)).type("edited");
		plugin.restart();
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		await plugin.open(PATH);
		const again = await plugin.open(OTHER);
		expect(again.restored).toBe(true);
		expect(await again.doc.save()).toBe("saved");
		const got = (await has(again.file)).v;
		expect(got).toEqual(B);
	});
	it("V01 restored alone, the copy has the numbered name: b.deck keeps its own video", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		noVideoBeside(plugin);
		await plugin.open(PATH);
		await (await plugin.open(OTHER)).type("edited");
		plugin.restart();
		const again = await plugin.open(OTHER);
		expect(await again.doc.save()).toBe("saved");
		const got = (await has(again.file)).v;
		expect(got).toEqual(B);
	});
	it("V01 a copy left by 0.2.1 (no word about videos)", async () => {
		quiet();
		const plugin = new Plugin();
		const f = plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		const { hashBytes } = await import("../../src/shell/hash");
		await plugin.copies.write({ path: OTHER, savedAt: 1, baseHash: hashBytes(await f.read()), bytes: asBuffer(await fileOf(deckOf([video("v", V1), text("t", "old edit")]), {})) });
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		await plugin.open(PATH);
		const again = await plugin.open(OTHER);
		expect(again.textNow()).toBe("old edit");
		expect(await again.doc.save()).toBe("saved");
		const got = (await has(again.file)).v;
		expect(got).toEqual(B);
	});
	it("V01 the deck of such a copy is gone, and it is made a new file: not another deck's video, unasked", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		noVideoBeside(plugin);
		await (await plugin.open(OTHER)).type("edited");
		plugin.restart();
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		await plugin.open(PATH);
		const copy = await plugin.copies.read(OTHER);
		if (!copy) throw new Error("no copy");
		const bytes = await asFile(plugin.copies, plugin.media, copy);
		expect((await has({ bytes })).v).not.toEqual(A);
	});
});

describe("V01 what tells one video from another", () => {
	it("V01 what the copy says about its video counts before what the store has under the name", async () => {
		const plugin = new Plugin();
		plugin.file(OTHER, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: B }));
		await (await plugin.open(OTHER)).type("edited");
		plugin.restart();
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		await plugin.open(PATH);
		const again = await plugin.open(OTHER);
		expect(await again.doc.save()).toBe("saved");
		expect((await has(again.file)).v).toEqual(B);
	});
	it("V01 two videos of one length are told apart by their bytes", async () => {
		const store = new MediaStore();
		const one = await store.add(A, "mp4");
		const two = await store.add(B, "mp4");
		expect(two).not.toBe(one);
		expect(new Uint8Array(await (store.get(String(two)) as Blob).arrayBuffer())).toEqual(B);
	});
	it("V01 a write that says it worked and was cut short is not named by the marker", async () => {
		quiet();
		const plugin = new Plugin();
		plugin.file(PATH, await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		const real = plugin.folder.writeBinary.bind(plugin.folder);
		plugin.folder.writeBinary = (path, data) => real(path, path.includes("/video-") ? data.slice(0, 100) : data);
		const tab = await plugin.open(PATH);
		await tab.type("edited");
		expect(tab.ui.notKept).toHaveLength(1);
		expect(videoFilesIn(plugin.folder)).toEqual([]);
	});
});
