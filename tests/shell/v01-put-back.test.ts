// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MediaStore } from "../../src/core/io/media-store";
import type { DocDeps } from "../../src/shell/deck-doc";
import { FIND_MS } from "../../src/shell/doc-videos";
import { EditorTab } from "../../src/shell/editor-tab";
import { FolderCopyStore } from "../../src/shell/working-copy";
import { installFakeCanvas } from "../core/render-dom";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosIn } from "../core/v01-helpers";
import { CopyFolder } from "./copy-folder";
import { ManualTimers, MemFile, settle } from "./doc-rig";
import { Saying } from "./v01-rig";

// V01: "restore" is the only thing that replaces a deck that is shown. While the videos of the copy are looked for there
// is no editor to type into, and it does not stay away for ever.

installFakeCanvas();
const A = videoBytes(1);
const open: EditorTab[] = [];
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
	for (const tab of open.splice(0)) tab.close();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

/** A deck whose copy has one more video; looking for it ends when `go` is called. `saved`: the deck has that video too,
 *  by name only, and the copy is there for that. */
async function asked(answer = true, first: (media: MediaStore) => void | Promise<void> = () => undefined, saved = false, fails = false) {
	const media = new MediaStore();
	const copies = new FolderCopyStore(new CopyFolder(), "rec");
	const keep = { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined };
	await copies.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: asBuffer(await fileOf(deckOf([video("v", V1), text("t")]), {})), ...(saved ? { saved } : {}) }, undefined, keep);
	let go: () => void = () => undefined;
	const gate = new Promise<void>((r) => (go = r));
	const real = copies.video.bind(copies);
	copies.video = async (...a) => {
		await gate;
		if (fails) throw new Error("EIO");
		return real(...a);
	};
	const file = new MemFile(asBuffer(await fileOf(deckOf(saved ? [video("v", V1), text("t")] : [text("t")]), {})));
	await first(media);
	const ui = new Saying();
	ui.restoreAnswer = answer;
	ui.overwriteAnswer = true;
	const timers = new ManualTimers();
	const deps: Omit<DocDeps, "editor"> = { file, copies, media, path: () => "a.deck", timers, ui, marker: () => undefined };
	const tab = new EditorTab(document.body.appendChild(document.createElement("div")), { lang: "zh-TW", idPrefix: `p${String(open.length)}`, isActive: () => true, readFile: file.read }, { settings: () => ({}), services: {} }, deps);
	open.push(tab);
	await tab.open();
	await settle(20);
	const ids = () => elementsOf(tab.currentDeck()).map((e) => e.id);
	return { tab, ui, file, timers, ids, go, media, copies };
}

describe("V01 a copy with a video is put back", () => {
	it("V01 there is nothing to type into from the answer on until the deck of the copy is there", async () => {
		const { tab, ids, go, file, timers } = await asked();
		expect(tab.editor).toBeNull();
		expect(await tab.save()).toBe("unchanged");
		go();
		await tab.settled;
		expect([...timers.pending.values()].filter((t) => t.ms === FIND_MS)).toEqual([]);
		expect(ids()).toEqual(["v", "t"]);
		expect(await tab.save()).toBe("saved");
		expect(videosIn(file.bytes)).toEqual({ [V1]: A });
	});

	it("V01 the search takes too long: the deck comes without the video, which counts as not readable and is put in later", async () => {
		const { tab, ids, go, file, timers, ui } = await asked();
		timers.run(FIND_MS);
		await tab.settled;
		expect(ids()).toEqual(["v", "t"]);
		expect(ui.unread).toEqual([]); // it is still being looked for
		expect(await tab.save()).toBe("saved");
		expect(videosIn(file.bytes)).toEqual({});
		go();
		await settle(20);
		expect(await tab.save()).toBe("saved");
		expect(videosIn(file.bytes)).toEqual({ [V1]: A });
	});

	it("V01 the search takes too long and ends while the deck is saved: the video is put in by the next save", async () => {
		const { tab, go, file, timers } = await asked();
		timers.run(FIND_MS);
		await tab.settled;
		const write = file.write.bind(file);
		file.write = async (bytes) => {
			go();
			await settle(20);
			await write(bytes);
			file.write = write;
		};
		expect(await tab.save()).toBe("saved");
		expect(videosIn(file.bytes)).toEqual({});
		expect(await tab.save()).toBe("saved");
		expect(videosIn(file.bytes)).toEqual({ [V1]: A });
	});

	it("V01 the search takes too long and then fails: that is told then", async () => {
		const { tab, go, timers, ui } = await asked(true, () => undefined, false, true);
		timers.run(FIND_MS);
		await tab.settled;
		expect([ui.unread, ui.missing]).toEqual([[], []]);
		go();
		await settle(20);
		expect(ui.unread).toEqual([[["v.mp4"], false]]);
	});

	it("V01 the copy cannot be taken up after the editor went away: the file is shown again", async () => {
		const { tab, ids, ui, go } = await asked(true, (media) => void (media.awaiting = () => { throw new Error("broken"); }));
		ui.askRestore = (info) => Promise.resolve(ui.restoreAsked.push(info) < 5); // it must not be asked about for ever
		go();
		await tab.settled;
		expect(tab.editor).not.toBeNull();
		expect(ids()).toEqual(["t"]);
		expect([ui.restoreAsked.length, ui.unreadable]).toEqual([1, 1]);
	});

	it("V01 a deck that lacks its video, whose name is another film's in an open deck: its own is put in, and the editor stays", async () => {
		const other = videoBytes(2, 7001);
		const { tab, file, go, media } = await asked(true, (m) => m.put(V1, other).then(() => undefined), true);
		const before = tab.editor;
		go();
		await tab.settled;
		expect(tab.editor).toBe(before);
		expect(await tab.save()).toBe("saved");
		expect(Object.values(videosIn(file.bytes))).toEqual([A]);
		expect(media.get(V1)?.size).toBe(other.length);
	});

	it("V01 the person does not want it back: the editor stays, and what is typed in it", async () => {
		const { tab, ids, go } = await asked(false);
		const before = tab.editor;
		expect(ids()).toEqual(["t"]);
		const t = elementsOf(tab.editor?.deck)[0];
		if (t) t.x = 99;
		go();
		await tab.settled;
		expect(tab.editor).toBe(before);
		expect(elementsOf(tab.currentDeck())[0]?.x).toBe(99);
	});
});
