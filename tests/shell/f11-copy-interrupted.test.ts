import { beforeAll, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies, type WorkingCopy } from "../../src/shell/working-copy";
import { CopyFolder, type Cut } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig } from "./doc-rig";

// F11: whatever step the writing of a working copy stops at, a whole copy can be read back afterwards: the one being
// written when it was finished, otherwise the one before it.

const DIR = "rec";
const PATH = "Notes/talk.deck";
const SLOT = `${DIR}/copy-${hashText(PATH)}`;
const store = (folder: CopyFolder) => new FolderCopyStore(folder, DIR, () => 7);

const decks: ArrayBuffer[] = [];
beforeAll(async () => {
	for (let n = 0; n < 5; n++) decks.push(await bytesOf(deckWith(`edits ${String(n)}`)));
});
const copy = (n: number): WorkingCopy => ({ path: PATH, savedAt: 1000 + n, baseHash: `h${String(n)}`, bytes: decks[n] as ArrayBuffer });

/** The two files as version 0.2.0 left them. */
function asOldVersion(folder: CopyFolder, n: number): void {
	const { path, savedAt, baseHash, bytes } = copy(n);
	folder.files.set(`${SLOT}.deck`, bytes);
	folder.files.set(`${SLOT}.json`, JSON.stringify({ format: 1, path, savedAt, baseHash }));
}

/** Which copy is read back; fails when it is not one of them, whole and with its own marker. */
async function readBack(folder: CopyFolder): Promise<number> {
	const got = await store(folder).read(PATH);
	const n = (got?.savedAt ?? 0) - 1000;
	expect(got).toMatchObject({ path: PATH, baseHash: `h${String(n)}` });
	expect(await deckFromBytes(got?.bytes as ArrayBuffer)).toEqual(deckWith(`edits ${String(n)}`));
	return n;
}

const CUTS: Cut[] = ["before", "half", "after"];
const BEFORE: [string, (folder: CopyFolder) => Promise<void>][] = [
	["a copy written by 0.2.0", (f) => Promise.resolve(asOldVersion(f, 0))],
	["one earlier copy", (f) => store(f).write(copy(0))],
	["two earlier copies", async (f) => {
		await store(f).write(copy(3));
		await store(f).write(copy(0));
	}],
];

/** Every way of stopping while copy `n` is written over what `folder` holds, each on a disk of its own. */
async function* stops(folder: CopyFolder, n: number, dead: boolean) {
	for (const how of CUTS) {
		for (let step = 0; ; step++) {
			const disk = folder.copy();
			disk.stopAt(step, how, dead);
			const failed = await store(disk).write(copy(n)).then(() => false, () => true);
			if (!disk.stopped) break;
			const at = `${how} ${disk.steps[step] ?? ""}`;
			disk.restart();
			yield { disk, failed, at };
		}
	}
}

describe("F11 the app is gone in the middle of writing a copy", () => {
	it.each(BEFORE)("F11 over %s: at every step the earlier or the new one is read back whole", async (_, before) => {
		const folder = new CopyFolder();
		await before(folder);
		const seen = new Set<number>();
		let stopped = 0;
		for await (const { disk, at } of stops(folder, 1, true)) {
			stopped++;
			const n = await readBack(disk);
			expect([0, 1], at).toContain(n);
			seen.add(n);
		}
		expect(stopped).toBeGreaterThan(9);
		expect([...seen].sort()).toEqual([0, 1]);
	});

	it.each(BEFORE)("F11 over %s: twice in a row, still nothing older than the last whole one", async (_, before) => {
		const folder = new CopyFolder();
		await before(folder);
		for await (const first of stops(folder, 1, true)) {
			const had = await readBack(first.disk);
			for await (const second of stops(first.disk, 2, true)) expect([had, 2], `${first.at}, then ${second.at}`).toContain(await readBack(second.disk));
		}
	});

	it("F11 after a stop the next copy is written and read as usual, and one copy is left of it all", async () => {
		const folder = new CopyFolder();
		asOldVersion(folder, 0);
		for await (const { disk } of stops(folder, 1, true)) {
			await store(disk).write(copy(2));
			expect(await readBack(disk)).toBe(2);
			expect(disk.files.size).toBe(2);
			await store(disk).clear(PATH);
			expect(disk.files.size).toBe(0);
		}
	});

	it("F11 the start-up list names the deck once at every step, with the time of the copy that is read", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		for await (const { disk, at } of stops(folder, 1, true)) {
			const n = await readBack(disk);
			expect(await listCopies(disk, DIR), at).toEqual([{ path: PATH, savedAt: 1000 + n }]);
		}
	});

	it("F11 removing a copy that is stopped never brings an earlier one back", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		for await (const { disk: both } of stops(folder, 1, true)) {
			const newest = await readBack(both);
			for (let step = 0; ; step++) {
				const disk = both.copy();
				disk.stopAt(step, "after");
				await store(disk).clear(PATH).catch(() => undefined);
				if (!disk.stopped) break;
				disk.restart();
				const left = await store(disk).read(PATH).catch(() => null);
				if (left) expect(left.savedAt).toBe(1000 + newest);
			}
		}
	});
});

describe("F11 a write that fails while the app goes on", () => {
	it.each(BEFORE)("F11 over %s: the failure is reported, and the earlier copy is read back at every step", async (_, before) => {
		const folder = new CopyFolder();
		await before(folder);
		for await (const { disk, failed, at } of stops(folder, 1, false)) {
			const n = await readBack(disk);
			if (failed) expect(n, at).toBe(0);
			else expect(n, at).toBe(1);
			expect(disk.files.size, at).toBeLessThanOrEqual(4);
		}
	});

	it("F11 bytes that reach the disk changed are noticed before the earlier copy is given up", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		const write = folder.writeBinary.bind(folder);
		folder.writeBinary = (path, data) => write(path, data.slice(0, 10));
		await expect(store(folder).write(copy(1))).rejects.toThrow();
		expect(await readBack(folder)).toBe(0);
	});

	it("F11 a marker that reaches the disk cut short is noticed too", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		const write = folder.write.bind(folder);
		folder.write = (path, data) => write(path, data.slice(0, 10));
		await expect(store(folder).write(copy(1))).rejects.toThrow();
		expect(await readBack(folder)).toBe(0);
	});
});

describe("F11 the two files of a copy that do not belong together", () => {
	it("F11 a deck that is not the one its marker names is not given out as the copy", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		folder.files.set(`${SLOT}.deck`, decks[1] as ArrayBuffer);
		await expect(store(folder).read(PATH)).rejects.toThrow();
	});

	it("F11 a deck file cut off over a copy of 0.2.0 never goes with that copy's marker", async () => {
		const folder = new CopyFolder();
		asOldVersion(folder, 0);
		folder.stopAt(3, "before"); // 0.2.0's copy is not removed yet
		await store(folder).write(copy(1)).catch(() => undefined);
		folder.restart();
		expect(folder.files.size).toBe(4);
		folder.stopAt(2, "before"); // its marker removed, the next deck written, the marker of that not
		await store(folder).write(copy(2)).catch(() => undefined);
		folder.restart();
		expect(await readBack(folder)).toBe(1);
		expect(await store(folder).setAside(PATH)).not.toBeNull();
		await expect(store(folder).read(PATH)).rejects.toThrow("marker");
	});

	it("F11 the clock was set back between two copies: the later one is still the one that is read", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(3));
		folder.stopAt(2, "before"); // the new one is whole, the earlier one not removed yet
		await store(folder).write(copy(1)).catch(() => undefined);
		folder.restart();
		expect(folder.files.size).toBe(4);
		expect(await readBack(folder)).toBe(1);
	});

	it("F11 a marker that cannot be read right now is an error, and nothing is written over that copy", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		const had = new Map(folder.files);
		folder.refuse = ".json";
		await expect(store(folder).read(PATH)).rejects.toThrow("EBUSY");
		await expect(store(folder).write(copy(1))).rejects.toThrow("EBUSY");
		expect(folder.files).toEqual(had);
	});
});

describe("F11 a tab that finds what an interrupted write left", () => {
	async function tab(folder: CopyFolder) {
		const r = await rig(deckWith("a"));
		r.deps.copies = store(folder);
		return r;
	}

	it("F11 0.2.0's copy is offered, and stays the one to go back to while the next one is written", async () => {
		const folder = new CopyFolder();
		asOldVersion(folder, 0);
		const r = await tab(folder);
		const got = await r.doc.offer();
		expect(got?.deck).toEqual(deckWith("edits 0"));
		r.editor.deck = got?.deck as typeof r.editor.deck;
		if (got) r.doc.restored(got);
		folder.stopAt(0, "half");
		edit(r, "edits 0", "more");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(folder.stopped).toBe(true);
		folder.restart();
		expect((await (await tab(folder)).doc.offer())?.deck).toEqual(deckWith("edits 0"));
	});

	it("F11 the newest copy is damaged and an earlier one is whole: the damaged one is kept aside, the earlier one offered", async () => {
		const folder = new CopyFolder();
		await store(folder).write(copy(0));
		folder.stopAt(2, "before");
		await store(folder).write(copy(1)).catch(() => undefined);
		folder.restart();
		expect(folder.files.size).toBe(4);
		const newest = [...folder.files].find(([, data]) => data === decks[1])?.[0] as string;
		folder.files.set(newest, new Uint8Array([80, 75, 1]).buffer);
		const r = await tab(folder);
		let told = 0;
		r.ui.copyUnreadable = () => void told++;
		expect((await r.doc.offer())?.deck).toEqual(deckWith("edits 0"));
		expect(told).toBe(1);
		expect([...folder.files.keys()].filter((k) => k.includes("kept-"))).toHaveLength(2);
	});

	it("F11 the very first copy was cut off before its marker: what is there is kept aside and told, not written over", async () => {
		const folder = new CopyFolder();
		folder.files.set(`${SLOT}.deck`, decks[0] as ArrayBuffer);
		const r = await tab(folder);
		let told = 0;
		r.ui.copyUnreadable = () => void told++;
		expect(await r.doc.offer()).toBeNull();
		expect(told).toBe(1);
		expect([...folder.files.entries()]).toEqual([[`${DIR}/kept-${hashText(PATH)}-7.deck`, decks[0]]]);
	});
});
