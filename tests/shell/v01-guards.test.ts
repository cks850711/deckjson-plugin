import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { listCopies } from "../../src/shell/working-copy";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosByElement, type Rec } from "../core/v01-helpers";
import { Say, settle } from "./doc-rig";
import { DIR, Plugin, videoFilesIn } from "./v01-rig";

// V01: single guards around "a copy stays while the deck owes a video", each of which would be missed by no other test.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const PATH = "b.deck";
const OTHER = "bbbbbbbbbbbbbbbb.mp4";
afterEach(() => void vi.restoreAllMocks());
type Tab = Awaited<ReturnType<Plugin["open"]>>;
const els = (tab: { editor: { deck: Rec } }) => (tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements as Rec[];
const inFile = async (tab: { file: { bytes: ArrayBuffer } }) => videosByElement(await deckFromBytes(tab.file.bytes), tab.file.bytes);
const paths = async (p: Plugin) => (await listCopies(p.folder, DIR)).map((c) => c.path);
const pasted = (a: Tab) => structuredClone(els(a).find((e) => e.id === "new") as Rec);

/** a.deck has video B only in recovery/, where it cannot be read now. b.deck has none. */
async function unread() {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const p = new Plugin();
	p.file("a.deck", await fileOf(deckOf([text("t")]), {}));
	p.file(PATH, await fileOf(deckOf([text("t")]), {}));
	const first = await p.open("a.deck");
	els(first).push(video("new", await p.media.add(B, "mp4")));
	await first.look();
	p.restart();
	p.folder.refuse = ".mp4";
	return { p, a: await p.open("a.deck") };
}
/** b.deck lacks its video `name`, and `deck` with A under V1 is its copy. */
async function lacking(name: string, deck: Rec, saved = false) {
	const p = new Plugin();
	p.file(PATH, await fileOf(deckOf([video("v", name), text("t")]), {}));
	const copy = { path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deck, {})), ...(saved ? { saved } : {}) };
	await p.copies.write(copy, undefined, { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined });
	vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
	return p;
}

describe("V01 when a copy is written and removed", () => {
	it("V01 the app is killed right after the file was written: a copy says which video it lacks", async () => {
		const { p, a } = await unread();
		const b = await p.open(PATH);
		els(b).push(pasted(a));
		const write = b.file.write.bind(b.file);
		let then: string[] = [];
		b.file.write = async (bytes) => {
			await write(bytes);
			then = [...p.folder.files].filter(([k]) => k.endsWith(".json")).map(([, v]) => v as string);
		};
		await b.doc.save();
		const mine = then.map((v) => JSON.parse(v) as { path: string; awaited?: object }).find((m) => m.path === PATH);
		expect(Object.keys(mine?.awaited ?? {})).toEqual([pasted(a).media]);
	});

	it("V01 a copy kept apart goes when its video is in the file", async () => {
		const { p, a } = await unread();
		await (await p.open(PATH)).type("of the first");
		const second = await p.open(PATH, true);
		els(second).push(pasted(a));
		await second.doc.save();
		expect(await paths(p)).toContain("b (1).deck");
		p.folder.refuse = null;
		expect(await second.doc.save()).toBe("saved");
		await second.doc.idle();
		expect(await inFile(second)).toEqual({ new: B });
		expect((await paths(p)).sort()).toEqual(["a.deck", PATH]);
	});

	it("V01 edits are given up in a tab whose copy cannot be read and cannot be moved: that copy is not removed", async () => {
		const { p } = await unread();
		await (await p.open(PATH)).type("edits");
		const marker = [...p.folder.files].find(([k, v]) => k.endsWith(".json") && (v as string).includes(PATH))?.[0] ?? "";
		const deck = marker.replace(/\.json$/, ".deck");
		p.restart();
		p.folder.files.set(deck, new ArrayBuffer(3));
		p.folder.rename = () => Promise.reject(new Error("locked"));
		const tab = await p.open(PATH);
		await tab.type("more");
		await tab.doc.discard();
		expect([p.folder.files.has(marker), p.folder.files.has(deck)]).toEqual([true, true]);
	});

	it("V01 the tab shows another file while the copy's video is looked for: nothing is done for the deck before", async () => {
		const { p, a } = await unread();
		const b = await p.open(PATH);
		els(b).push(pasted(a));
		await b.doc.save();
		await b.doc.idle();
		p.folder.refuse = null;
		let go: () => void = () => undefined;
		const gate = new Promise<void>((done) => (go = done));
		const real = p.copies.video.bind(p.copies);
		p.copies.video = async (...x) => (await gate, real(...x));
		const given = b.doc.discard();
		await settle(5);
		const clear = vi.spyOn(p.copies, "clear");
		const write = vi.spyOn(p.copies, "write");
		b.doc.begin(b.file.bytes);
		go();
		await given;
		expect([clear.mock.calls.length, write.mock.calls.length]).toEqual([0, 0]);
	});

	it("V01 the file is changed outside, and there is typing while the copy's video is looked for: that is asked about, not replaced", async () => {
		const { p, a } = await unread();
		const b = await p.open(PATH);
		els(b).push(pasted(a));
		await b.doc.save();
		await b.doc.idle();
		let go: () => void = () => undefined;
		const gate = new Promise<void>((done) => (go = done));
		const real = p.copies.video.bind(p.copies);
		p.copies.video = async (...x) => (await gate, real(...x));
		b.file.bytes = asBuffer(await fileOf(deckOf([text("t", "outside")]), {}));
		const told = b.doc.externalChange();
		await settle(5);
		(els(b).find((e) => e.id === "t") as Rec).x = 77;
		go();
		expect(await told).toBe("keep");
		expect(b.ui.externalAsked).toBe(1);
	});

	it("V01 edits given up once do not stop a later video from being due", async () => {
		const { p, a } = await unread();
		const b = await p.open(PATH);
		els(b).push(pasted(a));
		await b.doc.discard();
		await b.type("on");
		expect(await b.doc.save()).toBe("saved");
		p.folder.refuse = null;
		expect(await b.doc.save()).toBe("saved");
		expect(await inFile(b)).toEqual({ new: B });
	});
});

describe("V01 which video it is", () => {
	it("V01 an older copy that says no `lacks`, in another element: the same name will do", async () => {
		const p = await lacking(V1, deckOf([video("w", V1), text("t")]));
		const tab = await p.open(PATH);
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ v: A });
	});

	it("V01 the element has another video in the copy than in the file: it is not taken for that", async () => {
		const p = await lacking(OTHER, deckOf([video("v", V1), text("t")]));
		const tab = await p.open(PATH);
		await tab.type("x");
		await tab.doc.save();
		expect(await inFile(tab)).toEqual({ v: null });
	});

	it("V01 a video file that is gone and comes back, as with a slow sync, is put in", async () => {
		const p = await lacking(V1, deckOf([video("v", V1), text("t")]), true);
		const [at] = videoFilesIn(p.folder);
		const bytes = p.folder.files.get(at ?? "") as ArrayBuffer;
		p.folder.files.delete(at ?? "");
		const tab = await p.open(PATH);
		expect(tab.ui.missing).toEqual([1]);
		p.folder.files.set(at ?? "", bytes);
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ v: A });
	});

	it("V01 a video nobody showed is pasted from another tab, which is closed: it is put in like any other", async () => {
		const { p, a } = await unread();
		await p.copies.write(
			{ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([text("t")]), {})) }, undefined,
			{ videos: [{ name: String(pasted(a).media), blob: new Blob([B as BlobPart]) }], failed: () => undefined },
		);
		vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
		const b = await p.open(PATH);
		els(b).push(pasted(a));
		await a.doc.shutdown();
		p.folder.refuse = null;
		expect(await b.doc.save()).toBe("saved");
		await b.doc.save();
		expect(await inFile(b)).toEqual({ new: B });
	});

	it.each(["read", "video"] as const)("V01 the deck is saved while %s() of its copy is not over, and that ends during the writing: nobody is told of a missing video, and it is put in next", async (what) => {
		const p = await lacking(V1, deckOf([video("v", V1), text("t")]), true);
		let go: () => void = () => undefined;
		const gate = new Promise<void>((done) => (go = done));
		const real = (p.copies[what] as (...x: unknown[]) => Promise<unknown>).bind(p.copies);
		(p.copies as unknown as Record<string, unknown>)[what] = async (...x: unknown[]) => (await gate, real(...x));
		const tab = await p.open(PATH, false, async ({ editor, doc, file }) => {
			await settle(20);
			(elementsOf(editor.deck).find((e) => e.id === "t") as Rec).x = 77;
			const write = file.write.bind(file);
			file.write = async (bytes) => {
				go();
				await settle(20);
				await write(bytes);
				file.write = write;
			};
			expect(await doc.save()).toBe("saved");
		});
		if (what === "video") expect(tab.ui.missing).toEqual([]);
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		expect(await inFile(tab)).toEqual({ v: A });
		expect([...p.folder.files.keys()]).toEqual([]);
	});
});
