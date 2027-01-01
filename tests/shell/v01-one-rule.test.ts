import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { listCopies } from "../../src/shell/working-copy";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosByElement, type Rec } from "../core/v01-helpers";
import { COPY_MS, LOOK_MS, Say, settle } from "./doc-rig";
import { DIR, Plugin, videoFilesIn } from "./v01-rig";

// V01: while the deck owes a video, a working copy is there, whoever asks: a tab that never wrote one, a second tab, one
// whose last write failed, one whose own copy is stuck. And the person is only promised what is there.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const PATH = "b.deck";
afterEach(() => void vi.restoreAllMocks());
type Tab = Awaited<ReturnType<Plugin["open"]>>;
const els = (tab: Tab) => (tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements as Rec[];
const inFile = async (tab: { file: { bytes: ArrayBuffer } }) => videosByElement(await deckFromBytes(tab.file.bytes), tab.file.bytes);
const copies = (p: Plugin) => listCopies(p.folder, DIR);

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
	const a = await p.open("a.deck");
	const pasted = () => structuredClone(els(a).find((e) => e.id === "new") as Rec);
	return { p, a, pasted };
}

describe("V01 a copy is left for a video the saved file lacks, and the notice says what is there", () => {
	it("V01 the folder cannot be written: nothing is promised, and the next save tries again without an edit", async () => {
		const { p, pasted } = await unread();
		const tab = await p.open(PATH);
		els(tab).push(pasted());
		const real = p.folder.writeBinary.bind(p.folder);
		p.folder.writeBinary = () => Promise.reject(new Error("ENOSPC"));
		expect(await tab.doc.save()).toBe("saved");
		expect(tab.ui.unkept).toEqual([[["new.mp4"], false]]);
		expect(tab.ui.unread.filter(([, saved]) => saved)).toEqual([]);
		expect((await copies(p)).map((c) => c.path)).toEqual(["a.deck"]);
		p.folder.writeBinary = real;
		expect(await tab.doc.save()).toBe("unchanged");
		await tab.doc.idle();
		expect(await copies(p)).toContainEqual({ path: PATH, savedAt: p.now, saved: true });
	});

	it("V01 closing tries again too", async () => {
		const { p, pasted } = await unread();
		const tab = await p.open(PATH);
		els(tab).push(pasted());
		const real = p.folder.writeBinary.bind(p.folder);
		p.folder.writeBinary = () => Promise.reject(new Error("ENOSPC"));
		await tab.doc.save();
		await tab.doc.idle();
		p.folder.writeBinary = real;
		await tab.doc.shutdown();
		expect(await copies(p)).toContainEqual({ path: PATH, savedAt: p.now, saved: true });
	});

	it("V01 a second tab, while the first one has edits in its own copy: both stay, and it is told that the video is kept apart", async () => {
		const { p, pasted } = await unread();
		const first = await p.open(PATH);
		await first.type("of the first");
		const second = await p.open(PATH, true);
		els(second).push(pasted());
		expect(await second.doc.save()).toBe("saved");
		expect(second.ui.unkept).toEqual([[["new.mp4"], true]]);
		const there = await copies(p);
		expect(there).toContainEqual({ path: PATH, savedAt: p.now });
		expect(there).toContainEqual({ path: "b (1).deck", savedAt: p.now, saved: true });
		p.restart();
		expect((await p.open(PATH)).textNow()).toBe("of the first");
	});

	it("V01 the first tab then has edits: they get the place under the path of their deck", async () => {
		const { p, pasted } = await unread();
		const first = await p.open(PATH);
		const second = await p.open(PATH, true);
		els(second).push(pasted());
		await second.doc.save();
		await first.type("of the first");
		const there = await copies(p);
		expect(there).toContainEqual({ path: PATH, savedAt: p.now });
		expect(there).toContainEqual({ path: "b (1).deck", savedAt: p.now, saved: true });
	});

	it("V01 a copy that cannot be read and cannot be moved is not touched: the video is kept apart from it", async () => {
		const { p } = await unread();
		await (await p.open(PATH)).type("edits");
		const mine = [...p.folder.files.keys()].filter((k) => k.endsWith(".json") && (p.folder.files.get(k) as string).includes(PATH));
		const deck = (mine[0] ?? "").replace(/\.json$/, ".deck");
		p.restart();
		p.folder.files.set(deck, new ArrayBuffer(3));
		p.folder.rename = () => Promise.reject(new Error("locked"));
		const a = await p.open("a.deck");
		const tab = await p.open(PATH);
		expect(tab.ui.unreadable).toBe(1);
		els(tab).push(structuredClone(els(a).find((e) => e.id === "new") as Rec));
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.discard();
		expect(p.folder.files.get(deck)).toEqual(new ArrayBuffer(3));
		expect(tab.ui.unkept).toEqual([[["new.mp4"], true]]);
	});

	it("V01 the file is changed outside before the copy could be written: it is written before the tab shows the new file", async () => {
		const { p, pasted } = await unread();
		const tab = await p.open(PATH);
		els(tab).push(pasted());
		const real = p.folder.writeBinary.bind(p.folder);
		p.folder.writeBinary = () => Promise.reject(new Error("ENOSPC"));
		await tab.doc.save();
		await tab.doc.idle();
		p.folder.writeBinary = real;
		tab.file.bytes = asBuffer(await fileOf(deckOf([text("t", "outside")]), {}));
		expect(await tab.doc.externalChange()).toBe("reload");
		expect((await copies(p)).map((c) => c.path)).toContain(PATH);
	});
});

describe("V01 the file is saved around the search for its videos", () => {
	/** b.deck lacks its video, and the copy is only there for that. */
	async function lacking() {
		const p = new Plugin();
		const bytes = await fileOf(deckOf([video("v", V1), text("t")]), {});
		p.file(PATH, bytes);
		await p.copies.write({ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(bytes), saved: true }, undefined, { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined });
		let go: () => void = () => undefined;
		const gate = new Promise<void>((done) => (go = done));
		const real = p.copies.video.bind(p.copies);
		p.copies.video = async (...a) => (await gate, real(...a));
		return { p, go };
	}

	it("V01 what is typed during the search gets its copy in time, with the video still known", async () => {
		const { p, go } = await lacking();
		const tab = await p.open(PATH, false, async ({ editor, doc, timers }) => {
			await settle(20);
			(elementsOf(editor.deck).find((e) => e.id === "t") as Rec).x = 77;
			doc.changed();
			timers.run(LOOK_MS);
			timers.run(COPY_MS);
			await doc.idle();
			expect(await copies(p)).toEqual([{ path: PATH, savedAt: p.now }]);
			expect(videoFilesIn(p.folder)).toHaveLength(1);
			go();
		});
		expect(elementsOf(tab.editor.deck).find((e) => e.id === "t")?.x).toBe(77);
		expect(await copies(p)).toEqual([{ path: PATH, savedAt: p.now }]);
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ v: A });
	});

	it("V01 the video is found while the file is being written without it: it is due, and its copy stays until then", async () => {
		const { p, go } = await lacking();
		const tab = await p.open(PATH, false, async ({ editor, doc, file }) => {
			await settle(20);
			(elementsOf(editor.deck).find((e) => e.id === "t") as Rec).x = 77;
			const write = file.write.bind(file);
			file.write = async (bytes) => {
				go();
				await settle(20);
				await write(bytes);
			};
			expect(await doc.save()).toBe("saved");
			file.write = write;
		});
		expect(await inFile(tab)).toEqual({ v: null });
		expect(videoFilesIn(p.folder)).toHaveLength(1);
		expect(tab.doc.isDirty).toBe(true);
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		expect(await inFile(tab)).toEqual({ v: A });
		expect([...p.folder.files.keys()]).toEqual([]);
	});
});

describe("V01 a name that may mean the video, or may not", () => {
	it("V01 the file lacks one and the copy has one under a like name, in another element: it is not put in, and not removed", async () => {
		const p = new Plugin();
		p.file(PATH, await fileOf(deckOf([video("v", V1.replace(".", "-1.")), text("t")]), {}));
		const keep = { videos: [{ name: V1, blob: new Blob([B as BlobPart]) }], failed: () => undefined };
		await p.copies.write({ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("w", V1)]), {})) }, undefined, keep);
		vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
		const tab = await p.open(PATH);
		await tab.type("x");
		await tab.doc.save();
		await tab.doc.idle();
		expect(await inFile(tab)).toEqual({ v: null });
		expect(videoFilesIn(p.folder)).toHaveLength(1);
		tab.remove("v");
		await tab.doc.save();
		await tab.doc.idle();
		expect([...p.folder.files.keys()]).toEqual([]);
	});

	it("V01 a copy put back that does not say which video it has: not another deck's with that name", async () => {
		const p = new Plugin();
		p.file("a.deck", await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
		p.file(PATH, await fileOf(deckOf([text("t")]), {}));
		await p.open("a.deck");
		await p.copies.write({ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("new", V1), text("t")]), {})) });
		const tab = await p.open(PATH);
		expect(tab.ui.missing).toEqual([1]);
		tab.ui.overwriteAnswer = true;
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ new: null });
	});

	it("V01 a tab says another path than before: what the copy at the old one says about a video goes along", async () => {
		const p = new Plugin();
		const bytes = asBuffer(await fileOf(deckOf([video("v", V1)]), {}));
		const tab = {};
		const copy = { savedAt: 1, baseHash: "h", bytes };
		await p.copies.write({ ...copy, path: PATH }, tab, { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined });
		const [at] = videoFilesIn(p.folder);
		await p.copies.write({ ...copy, path: "c.deck" }, tab, { videos: [{ name: V1, blob: null }], failed: () => undefined });
		expect((await p.copies.read("c.deck"))?.awaited).toEqual({ [V1]: at?.split("/").pop() });
		expect(videoFilesIn(p.folder)).toEqual([at]);
	});
});
