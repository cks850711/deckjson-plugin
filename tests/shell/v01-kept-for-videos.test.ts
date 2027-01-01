import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { asFile } from "../../src/shell/doc-videos";
import { remindLeftovers, type LeftoverAnswer, type LeftoverDeps } from "../../src/shell/leftovers";
import { hashBytes } from "../../src/shell/hash";
import { listCopies } from "../../src/shell/working-copy";
import { asBuffer, deckOf, fileOf, text, V1, video, videoBytes, videosByElement, videosIn, type Rec } from "../core/v01-helpers";
import { Say } from "./doc-rig";
import { DIR, Plugin, videoFilesIn } from "./v01-rig";

// V01: every way a working copy is removed, while a video that only the recovery folder has cannot be read. The deck
// is saved all the same; the video stays where it is, nobody is asked about it, and a later save puts it in.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const PATH = "Notes/a.deck";
const OTHER = "Notes/b.deck";
afterEach(() => void vi.restoreAllMocks());

type Tab = Awaited<ReturnType<Plugin["open"]>>;
const add = (tab: Tab, el: Rec) => void (tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements.push(el);
const inFile = async (tab: { file: { bytes: ArrayBuffer } }) => videosByElement(await deckFromBytes(tab.file.bytes), tab.file.bytes);
const copiesOf = (plugin: Plugin) => listCopies(plugin.folder, DIR);

/** A deck without videos on disk, whose working copy has one more video, B, that cannot be read after the restart. */
async function unread() {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const plugin = new Plugin();
	plugin.file(PATH, await fileOf(deckOf([text("t")]), {}));
	const first = await plugin.open(PATH);
	const name = String(await plugin.media.add(B, "mp4"));
	add(first, video("new", name));
	await first.look();
	plugin.restart();
	plugin.folder.refuse = ".mp4";
	return { plugin, name, video: videoFilesIn(plugin.folder)[0] ?? "" };
}
/** What must be true after any of it: once the video can be read, the next start has it, and nothing is left behind. */
async function turnsUp(plugin: Plugin, want: Record<string, Uint8Array | null>, saves: string) {
	plugin.folder.refuse = null;
	plugin.restart();
	const asked = vi.spyOn(Say.prototype, "askRestore");
	const tab = await plugin.open(PATH);
	expect(asked).not.toHaveBeenCalled();
	expect(tab.doc.isDirty).toBe(saves === "saved");
	expect(await tab.doc.save()).toBe(saves);
	await tab.doc.idle();
	expect(await inFile(tab)).toEqual(want);
	expect([...plugin.folder.files.keys()]).toEqual([]);
}

describe("V01 a deck is saved while one of its videos cannot be read", () => {
	it("V01 the person is told which one; the next start asks nothing, and a save without any edit puts it in", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		expect(tab.ui.unread).toEqual([[["new.mp4"], false]]);
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		expect(tab.ui.unread[1]).toEqual([["new.mp4"], true]);
		expect(tab.ui.missing).toEqual([]);
		expect(tab.doc.isDirty).toBe(false);
		expect(await inFile(tab)).toEqual({ new: null });
		expect(await copiesOf(plugin)).toEqual([{ path: PATH, savedAt: plugin.now, saved: true }]);
		await turnsUp(plugin, { new: B }, "saved");
	});

	it("V01 in the same tab: nothing is written again and again meanwhile, and a second save puts it in", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		await tab.doc.idle();
		plugin.folder.steps = [];
		expect(tab.doc.flush()).toBeNull();
		await tab.look();
		expect(await tab.doc.save()).toBe("unchanged");
		await tab.doc.idle();
		expect(plugin.folder.steps).toEqual([]);
		plugin.folder.refuse = null;
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		expect(await inFile(tab)).toEqual({ new: B });
		expect([...plugin.folder.files.keys()]).toEqual([]);
	});

	it("V01 still unreadable at the next start: nothing is asked, it is told, and an edit and its save keep the video too", async () => {
		const { plugin, video: at } = await unread();
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		await tab.doc.shutdown();
		plugin.restart();
		const again = await plugin.open(PATH);
		expect(again.restored).toBe(false);
		expect(plugin.folder.steps).toEqual([]);
		expect(again.doc.isDirty).toBe(false);
		expect(again.ui.unread).toEqual([[["new.mp4"], false]]);
		await again.type("more");
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		expect(await again.doc.save()).toBe("saved");
		await again.doc.idle();
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		await turnsUp(plugin, { new: B }, "saved");
	});

	it("V01 the element is deleted, the deck saved, the deletion undone: the video is still there", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		const undo = tab.remove("new");
		await tab.type("x");
		expect(await tab.doc.save()).toBe("saved");
		await tab.doc.idle();
		undo();
		plugin.folder.refuse = null;
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ new: B });
	});

	it("V01 deleted for good: the video goes once it can be read", async () => {
		const { plugin, video: at } = await unread();
		const tab = await plugin.open(PATH);
		tab.remove("new");
		await tab.type("x");
		await tab.doc.save();
		await tab.doc.shutdown();
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		await turnsUp(plugin, {}, "unchanged");
	});

	it("V01 the file was saved without it, and after that the element is deleted and the tab left without saving", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		tab.remove("new");
		await tab.look();
		await tab.doc.discard();
		await turnsUp(plugin, { new: B }, "saved");
	});

	it("V01 what has turned up is unsaved until it is in the file; leaving without saving keeps it and asks once", async () => {
		const { plugin } = await unread();
		await (await plugin.open(PATH)).doc.save();
		plugin.folder.refuse = null;
		plugin.restart();
		const tab = await plugin.open(PATH);
		expect(tab.doc.hasChanges()).toBe(true);
		tab.ui.leaveAnswer = "discard";
		expect(await tab.doc.confirmLeave()).toBe(true);
		expect(tab.doc.hasChanges()).toBe(false);
		await tab.doc.shutdown();
		await turnsUp(plugin, { new: B }, "saved");
	});
});

describe("V01 the other ways a working copy is removed, while its video cannot be read", () => {
	/** The edits are given up, so the video is not in the deck; it still must not go before anyone could look at it. */
	const ways: [string, (tab: Tab, plugin: Plugin) => Promise<unknown>][] = [
		["the tab is left without saving", (tab) => tab.doc.discard()],
		["everything is undone", async (tab) => {
			tab.remove("new");
			await tab.look();
		}],
		["everything is undone and the app quits", async (tab) => {
			tab.remove("new");
			await tab.doc.flush();
		}],
		["everything is undone and the tab is closed", (tab) => {
			tab.remove("new");
			return tab.doc.shutdown();
		}],
		["the file's version is loaded", async (tab, plugin) => {
			tab.ui.externalAnswer = "load";
			tab.file.bytes = asBuffer(await fileOf(deckOf([text("t", "outside")]), {}));
			expect(await tab.doc.externalChange()).toBe("reload");
			await plugin.open(PATH);
		}],
	];
	it.each(ways)("V01 %s", async (_what, run) => {
		const { plugin, video: at } = await unread();
		const tab = await plugin.open(PATH);
		expect(tab.restored).toBe(true);
		await run(tab, plugin);
		await tab.doc.idle();
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		await turnsUp(plugin, {}, "unchanged");
	});

	it("V01 the person does not want the edits back", async () => {
		const { plugin, video: at } = await unread();
		vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
		expect((await plugin.open(PATH)).restored).toBe(false);
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		vi.restoreAllMocks();
		await turnsUp(plugin, {}, "unchanged");
	});

	it("V01 the edits are not wanted back, but the saved file lacks the video they name too", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		await tab.type("later");
		await tab.doc.shutdown();
		plugin.restart();
		const no = vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
		await plugin.open(PATH);
		expect(no).toHaveBeenCalledOnce();
		no.mockRestore();
		await turnsUp(plugin, { new: B }, "saved");
	});

	it("V01 the saved file was replaced by one that names no video: the copy goes only when its video could be read", async () => {
		const { plugin, video: at } = await unread();
		plugin.folder.refuse = null;
		for (const k of [...plugin.folder.files.keys()]) if (k !== at) plugin.folder.files.delete(k);
		const lacks = { [V1]: at.split("/").pop() ?? "" };
		await plugin.copies.write({ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("v", V1)]), {})), lacks, saved: true });
		plugin.folder.refuse = ".mp4";
		await plugin.open(PATH);
		expect(videoFilesIn(plugin.folder)).toEqual([at]);
		await turnsUp(plugin, {}, "unchanged");
	});

	it("V01 the deck is renamed: the copy that is there for its video goes along", async () => {
		const { plugin } = await unread();
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		await tab.doc.shutdown();
		plugin.file(OTHER, new Uint8Array(tab.file.bytes));
		await plugin.copies.move(PATH, OTHER);
		plugin.folder.refuse = null;
		plugin.restart();
		const again = await plugin.open(OTHER);
		expect(await again.doc.save()).toBe("saved");
		expect(await inFile(again)).toEqual({ new: B });
	});
});

describe("V01 the question at the start about a deck that is gone", () => {
	function leftovers(plugin: Plugin, answer: LeftoverAnswer) {
		const made = new Map<string, ArrayBuffer>();
		const said: string[] = [];
		const asked: string[] = [];
		let gone: Readonly<Record<string, string>> | null = null;
		const deps: LeftoverDeps = {
			list: () => copiesOf(plugin), read: (path) => plugin.copies.read(path), clear: (_p, copy) => plugin.copies.clearSame(copy),
			asFile: (copy) => asFile(plugin.copies, plugin.media, copy, undefined, (files) => (gone = files)),
			owe: async (copy, path, bytes) => {
				if (gone) await plugin.copies.write({ path, savedAt: copy.savedAt, baseHash: hashBytes(bytes), bytes, lacks: gone, saved: true });
				return true;
			},
			exists: (path) => plugin.files.has(path), openPaths: () => [], now: () => plugin.now, openDeck: () => Promise.resolve(),
			recover: (path, bytes) => (made.set(path, bytes), Promise.resolve(path)),
			ui: { ask: (info) => (asked.push(info.path), Promise.resolve(answer)), unreadable: (path) => void said.push(path), recovered: () => undefined },
		};
		return { made, said, asked, run: () => remindLeftovers(deps) };
	}

	it("V01 it is to be thrown away while the video cannot be read: it stays, that is told, and the next start asks again", async () => {
		const { plugin } = await unread();
		plugin.files.clear();
		const q = leftovers(plugin, "discard");
		const before = [...plugin.folder.files.keys()];
		await q.run();
		expect(q.said).toEqual([PATH]);
		expect([...plugin.folder.files.keys()]).toEqual(before);
		plugin.folder.refuse = null;
		await q.run();
		expect(q.asked).toEqual([PATH, PATH]);
		expect([...plugin.folder.files.keys()]).toEqual([]);
	});

	it("V01 it is made a new file while the video is not whole yet: what there is stays for the new file", async () => {
		const { plugin, video: at } = await unread();
		plugin.folder.refuse = null;
		plugin.folder.files.set(at, asBuffer(B.slice(0, 100))); // another computer's sync is not done
		plugin.files.clear();
		const q = leftovers(plugin, "recover");
		await q.run();
		const file = q.made.get(PATH) as ArrayBuffer;
		expect(videosIn(file)).toEqual({});
		expect(plugin.folder.files.has(at)).toBe(true);
		plugin.folder.files.set(at, asBuffer(B));
		plugin.file(PATH, new Uint8Array(file));
		await turnsUp(plugin, { new: B }, "saved");
	});

	it("V01 a copy that is only there for a video is not asked about because it is old", async () => {
		const { plugin } = await unread();
		await (await plugin.open(PATH)).doc.shutdown();
		const old = leftovers(plugin, "later");
		plugin.now += 40 * 24 * 60 * 60 * 1000;
		await old.run();
		expect(old.asked).toEqual([PATH]); // unsaved edits are
		const tab = await plugin.open(PATH);
		await tab.doc.save();
		await tab.doc.shutdown();
		plugin.now += 40 * 24 * 60 * 60 * 1000;
		const saved = leftovers(plugin, "later");
		await saved.run();
		expect(saved.asked).toEqual([]);
	});
});

describe("V01 which video is meant", () => {
	it("V01 another deck brings a video under the name of one that cannot be read: it is not taken for it", async () => {
		const { plugin, name } = await unread();
		plugin.file(OTHER, await fileOf(deckOf([video("v", name), text("t")]), { [name]: A }));
		await plugin.open(OTHER);
		const tab = await plugin.open(PATH);
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ new: null });
		await tab.doc.idle();
		plugin.folder.refuse = null;
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ new: B });
	});

	it("V01 the same the other way round: the other deck comes after it", async () => {
		const { plugin, name } = await unread();
		const tab = await plugin.open(PATH);
		plugin.file(OTHER, await fileOf(deckOf([video("v", name), text("t")]), { [name]: A }));
		const other = await plugin.open(OTHER);
		await other.type("x");
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ new: null });
		expect(await other.doc.save()).toBe("saved");
		expect(await inFile(other)).toEqual({ v: A });
	});

	it("V01 the program stopped after the video was written and before the marker had it: it is found all the same", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const plugin = new Plugin();
		plugin.file(PATH, await fileOf(deckOf([text("t")]), {}));
		const tab = await plugin.open(PATH);
		add(tab, video("new", await plugin.media.add(B, "mp4")));
		const real = plugin.folder.writeBinary.bind(plugin.folder);
		let written = false;
		plugin.folder.writeBinary = (path, data) => {
			if (written) return Promise.reject(new Error("stopped"));
			written = path.includes("/video-");
			return real(path, data);
		};
		await tab.look();
		expect(written).toBe(true);
		plugin.folder.writeBinary = real;
		plugin.restart();
		const again = await plugin.open(PATH);
		expect(await again.doc.save()).toBe("saved");
		expect(await inFile(again)).toEqual({ new: B });
	});

	it("V01 the file lacks a numbered video and the copy has one with that number: it need not be the same, and is not put in", async () => {
		const plugin = new Plugin();
		const numbered = V1.replace(".", "-1.");
		plugin.file(PATH, await fileOf(deckOf([video("v", numbered), text("t")]), {}));
		const keep = { videos: [{ name: numbered, blob: new Blob([B as BlobPart]) }], failed: () => undefined };
		await plugin.copies.write({ path: PATH, savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("w", numbered)]), {})) }, undefined, keep);
		vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
		const tab = await plugin.open(PATH);
		expect(tab.ui.missing).toEqual([1]);
		await tab.type("x");
		expect(await tab.doc.save()).toBe("saved");
		expect(await inFile(tab)).toEqual({ v: null });
	});
});
