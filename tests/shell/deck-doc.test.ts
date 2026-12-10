import { describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { hashBytes } from "../../src/shell/hash";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, until } from "./doc-rig";

// W05: what a deck tab keeps about its file. "Different" is a comparison of what the editor holds with what the file
// held; saving writes only then; nothing is lost when a write fails; the unsaved edits live on in a working copy.

describe("F02 a deck that is only looked at is not written", () => {
	it("F02 any number of change notices with the same content writes nothing, keeps no copy, shows no mark", async () => {
		const r = await rig();
		for (let i = 0; i < 20; i++) r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.file.writes).toHaveLength(0);
		expect(r.copies.writes).toBe(0);
		expect(r.copies.clears).toBe(0);
		expect(r.doc.isDirty).toBe(false);
		expect(r.marks).toEqual([]);
	});

	it("F02 saving a deck nothing was changed in writes nothing", async () => {
		const r = await rig();
		expect(await r.doc.save()).toBe("unchanged");
		expect(r.file.writes).toHaveLength(0);
		expect(r.file.reads).toBe(0);
	});

	it("F02 closing a deck nothing was changed in writes no file and no copy", async () => {
		const r = await rig();
		await r.doc.shutdown();
		expect(r.file.writes).toHaveLength(0);
		expect(r.copies.writes).toBe(0);
	});
});

describe("F05 saving", () => {
	it("F05 a change shows the mark after the quiet time, and saving writes the new deck once and removes the mark", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "a", "b");
		r.doc.changed();
		expect(r.doc.isDirty).toBe(false); // not looked at yet
		r.timers.run(LOOK_MS);
		expect(r.doc.isDirty).toBe(true);
		expect(r.marks).toEqual([true]);
		expect(await r.doc.save()).toBe("saved");
		expect(r.file.writes).toHaveLength(1);
		expect(await deckFromBytes(r.file.writes[0] as ArrayBuffer)).toEqual(r.editor.deck);
		expect(r.doc.isDirty).toBe(false);
		expect(r.marks).toEqual([true, false]);
		expect(r.doc.knownDiskHash).toBe(hashBytes(r.file.bytes));
	});

	it("F05 what is read back after saving is what was in the editor before saving", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "改過的字", "第二個");
		await r.doc.save();
		expect(await deckFromBytes(r.file.bytes)).toEqual(r.editor.deck);
	});

	it("F05 saving twice writes once: the second has nothing different", async () => {
		const r = await rig();
		edit(r, "x");
		await r.doc.save();
		expect(await r.doc.save()).toBe("unchanged");
		expect(r.file.writes).toHaveLength(1);
	});

	it("F05 undoing every change goes back to not different: no mark, no write", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		edit(r, "a");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		expect(r.doc.isDirty).toBe(false);
		expect(await r.doc.save()).toBe("unchanged");
		expect(r.file.writes).toHaveLength(0);
	});

	it("F05 what is typed while the file is being written is still different afterwards", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		const write = r.file.write;
		r.file.write = async (bytes) => {
			await write(bytes);
			edit(r, "b", "typed meanwhile");
		};
		expect(await r.doc.save()).toBe("saved");
		expect(r.doc.isDirty).toBe(true);
		expect(await deckFromBytes(r.file.bytes)).toEqual(deckWith("b"));
	});

	it("F05 a write that fails is told, the file stays as it was, and the edits stay in the tab and the working copy", async () => {
		const r = await rig(deckWith("a"));
		const original = r.file.bytes;
		edit(r, "b");
		r.file.failWrite = new Error("disk full");
		expect(await r.doc.save()).toBe("failed");
		expect(r.ui.failures).toEqual(["disk full"]);
		expect(r.ui.unsafe).toEqual([true]); // the old content could not be written back either: the person is told the file may be damaged
		expect(r.file.bytes).toBe(original);
		expect(r.file.writes).toHaveLength(0);
		r.doc.changed();
		r.timers.run(LOOK_MS);
		expect(r.doc.isDirty).toBe(true);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).not.toBeNull();
		r.file.failWrite = null;
		expect(await r.doc.save()).toBe("saved");
	});

	it("F05 a write that leaves other bytes behind is noticed and the file is put back as it was", async () => {
		const r = await rig(deckWith("a"));
		const original = r.file.bytes;
		edit(r, "b");
		r.file.corruptWrite = true;
		expect(await r.doc.save()).toBe("failed");
		expect(r.ui.failures).toHaveLength(1);
		expect(r.file.writes).toHaveLength(2);
		expect(r.file.writes[1]).toBe(original);
		expect(r.ui.unsafe).toEqual([false]);
	});

	it("F05 a file that cannot be read before saving is told and nothing is written", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		r.file.read = () => Promise.reject(new Error("gone"));
		expect(await r.doc.save()).toBe("failed");
		expect(r.ui.failures).toEqual(["gone"]);
		expect(r.file.writes).toHaveLength(0);
	});

	it("F05 a file changed by something else is not replaced unless the person says so", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "mine");
		const theirs = await bytesOf(deckWith("theirs"));
		r.file.bytes = theirs;
		expect(await r.doc.save()).toBe("cancelled");
		expect(r.ui.overwriteAsked).toBe(1);
		expect(r.file.bytes).toBe(theirs);
		r.ui.overwriteAnswer = true;
		expect(await r.doc.save()).toBe("saved");
		expect(await deckFromBytes(r.file.bytes)).toEqual(deckWith("mine"));
		expect(await r.doc.save()).toBe("unchanged");
		expect(r.ui.overwriteAsked).toBe(2);
	});

	it("F05 the editor failing to give its deck is not a change and not a crash", async () => {
		const r = await rig();
		r.deps.editor = () => ({ currentDeck: () => { throw new Error("boom"); } }) as never;
		const quiet = console.error;
		console.error = () => undefined;
		try {
			r.doc.changed();
			r.timers.run(LOOK_MS);
		} finally {
			console.error = quiet;
		}
		expect(r.doc.isDirty).toBe(false);
	});
});

describe("F06 the working copy", () => {
	it("F06 a change is kept in a copy after the quiet time, made on the fingerprint of the file it came from", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		expect(r.copies.writes).toBe(0);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.writes).toBe(1);
		expect(r.copies.copy?.path).toBe("Notes/talk.deck");
		expect(r.copies.copy?.baseHash).toBe(hashBytes(r.file.bytes));
		expect(r.copies.copy?.savedAt).toBe(1_700_000_000_000);
		expect(await deckFromBytes(r.copies.copy?.bytes as ArrayBuffer)).toEqual(deckWith("b"));
		expect(r.file.writes).toHaveLength(0);
	});

	it("F06 a burst of changes writes one copy, after the last of them", async () => {
		const r = await rig(deckWith("a"));
		for (const t of ["b", "bc", "bcd"]) {
			edit(r, t);
			r.doc.changed();
			r.timers.run(LOOK_MS);
		}
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.writes).toBe(1);
		expect(await deckFromBytes(r.copies.copy?.bytes as ArrayBuffer)).toEqual(deckWith("bcd"));
	});

	it("F06 saving removes the copy, and a copy waiting to be written is not written afterwards", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).not.toBeNull();
		edit(r, "c");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		await r.doc.save();
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).toBeNull();
		expect(r.copies.writes).toBe(1);
	});

	it("F06 going back to the saved state removes the copy", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		edit(r, "a");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		await r.doc.idle();
		expect(r.copies.copy).toBeNull();
	});

	it("F06 closing with unsaved edits writes the copy at once, without waiting for the quiet time", async () => {
		const r = await rig(deckWith("a"));
		edit(r, "b");
		await r.doc.shutdown();
		expect(r.copies.writes).toBe(1);
		expect(await deckFromBytes(r.copies.copy?.bytes as ArrayBuffer)).toEqual(deckWith("b"));
		expect(r.file.writes).toHaveLength(0);
		expect(r.timers.count).toBe(0);
	});

	it("F06 a copy that cannot be written is told once, not at every change", async () => {
		const r = await rig(deckWith("a"));
		r.copies.failWrite = new Error("read-only folder");
		const quiet = console.error;
		console.error = () => undefined;
		try {
			for (const t of ["b", "bc", "bcd"]) {
				edit(r, t);
				r.doc.changed();
				r.timers.run(LOOK_MS);
				r.timers.run(COPY_MS);
				await r.doc.idle();
			}
		} finally {
			console.error = quiet;
		}
		expect(r.ui.copyFailures).toEqual(["read-only folder"]);
	});
});

describe("F06 offering the copy when the deck is opened", () => {
	const withCopy = async (savedFor = deckWith("a")) => {
		const r = await rig(savedFor);
		r.copies.copy = { path: "Notes/talk.deck", savedAt: 1_700_000_000_000, baseHash: hashBytes(r.file.bytes), bytes: await bytesOf(deckWith("kept edits")) };
		return r;
	};

	it("F06 nothing is asked when there is no copy", async () => {
		const r = await rig();
		expect(await r.doc.offer()).toBeNull();
		expect(r.ui.restoreAsked).toHaveLength(0);
	});

	it("F06 a copy is offered; yes gives its deck and leaves the copy alone", async () => {
		const r = await withCopy();
		const got = await r.doc.offer();
		expect(r.ui.restoreAsked).toEqual([{ savedAt: 1_700_000_000_000, stale: false }]);
		expect(got?.deck).toEqual(deckWith("kept edits"));
		expect(r.copies.clears).toBe(0);
		expect(r.copies.copy).not.toBeNull();
	});

	it("F06 after restoring, the tab counts the edits as unsaved and keeps the copy", async () => {
		const r = await withCopy();
		const got = await r.doc.offer();
		edit(r, "kept edits");
		r.doc.restored(got as never);
		expect(r.doc.isDirty).toBe(true);
		expect(r.marks).toEqual([true]);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).not.toBeNull();
		expect(r.file.writes).toHaveLength(0);
	});

	it("F06 no: the copy is thrown away", async () => {
		const r = await withCopy();
		r.ui.restoreAnswer = false;
		expect(await r.doc.offer()).toBeNull();
		expect(r.copies.copy).toBeNull();
	});

	it("F06 while the question waits, the copy is neither rewritten nor removed", async () => {
		const r = await withCopy();
		let answer: (v: boolean) => void = () => undefined;
		r.ui.restoreAnswer = new Promise<boolean>((res) => (answer = res));
		const asking = r.doc.offer();
		await until(() => r.ui.restoreAsked.length === 1);
		edit(r, "typed while the question is open");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.clears).toBe(0);
		expect(r.copies.writes).toBe(0);
		answer(true);
		expect((await asking)?.deck).toEqual(deckWith("kept edits"));
	});

	it("F06 closing the tab while the question waits leaves the copy for next time", async () => {
		const r = await withCopy();
		let answer: (v: boolean) => void = () => undefined;
		r.ui.restoreAnswer = new Promise<boolean>((res) => (answer = res));
		const asking = r.doc.offer();
		await until(() => r.ui.restoreAsked.length === 1);
		await r.doc.shutdown();
		answer(false);
		expect(await asking).toBeNull();
		expect(r.copies.copy).not.toBeNull();
		expect(r.copies.writes).toBe(0);
	});

	it("F06 a copy made on an older file is offered as stale, and saving after restoring asks before replacing the newer file", async () => {
		const r = await rig(deckWith("a"));
		r.copies.copy = { path: "Notes/talk.deck", savedAt: 1, baseHash: "0-old", bytes: await bytesOf(deckWith("kept edits")) };
		const got = await r.doc.offer();
		expect(r.ui.restoreAsked[0]?.stale).toBe(true);
		edit(r, "kept edits");
		r.doc.restored(got as never);
		expect(await r.doc.save()).toBe("cancelled");
		expect(r.ui.overwriteAsked).toBe(1);
		expect(r.file.writes).toHaveLength(0);
	});

	it("F06 a copy that cannot be opened is told, skipped and not offered", async () => {
		const r = await rig();
		r.copies.copy = { path: "Notes/talk.deck", savedAt: 1, baseHash: hashBytes(r.file.bytes), bytes: new Uint8Array([80, 75, 1, 2]).buffer };
		expect(await r.doc.offer()).toBeNull();
		expect(r.ui.unreadable).toBe(1);
		expect(r.ui.restoreAsked).toHaveLength(0);
	});

	it("F06 a deck with no path is offered nothing", async () => {
		const r = await rig();
		r.deps.path = () => null;
		expect(await r.doc.offer()).toBeNull();
	});
});
