import { describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import type { KeptCopy } from "../../src/shell/copy-read";
import { hashBytes, hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies, type FilePort, type ListPort } from "../../src/shell/working-copy";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, until } from "./doc-rig";

// F09: a copy that cannot be read is kept, later changes get a copy of their own, and the person is told where it is.

const DIR = "rec";
const PATH = "Notes/talk.deck";
const SLOT = `${DIR}/copy-${hashText(PATH)}`;
const KEPT = `${DIR}/kept-${hashText(PATH)}-7`;

/** The plugin's folder in memory. */
class Port implements FilePort, ListPort {
	readonly files = new Map<string, ArrayBuffer | string>();
	/** Renames of a file ending in one of these fail. */
	failRename: string[] = [];
	failReadBinary = false;
	exists(path: string): Promise<boolean> {
		return Promise.resolve(path === DIR || this.files.has(path));
	}
	mkdir(): Promise<void> {
		return Promise.resolve();
	}
	readBinary(path: string): Promise<ArrayBuffer> {
		if (this.failReadBinary) return Promise.reject(new RangeError("Array buffer allocation failed"));
		return Promise.resolve(this.files.get(path) as ArrayBuffer);
	}
	writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		this.files.set(path, data);
		return Promise.resolve();
	}
	read(path: string): Promise<string> {
		return Promise.resolve(this.files.get(path) as string);
	}
	write(path: string, data: string): Promise<void> {
		this.files.set(path, data);
		return Promise.resolve();
	}
	remove(path: string): Promise<void> {
		this.files.delete(path);
		return Promise.resolve();
	}
	list(): Promise<{ files: string[] }> {
		return Promise.resolve({ files: [...this.files.keys()] });
	}
	rename(from: string, to: string): Promise<void> {
		if (this.failRename.some((end) => from.endsWith(end))) return Promise.reject(new Error("locked"));
		if (this.files.has(to)) return Promise.reject(new Error("Destination file already exists!"));
		this.files.set(to, this.files.get(from) as ArrayBuffer);
		this.files.delete(from);
		return Promise.resolve();
	}
}

const DAMAGED = new Uint8Array([80, 75, 1, 2]).buffer;

/** A tab on a small deck whose copy folder holds `copy` for it. */
async function world(copy: ArrayBuffer = DAMAGED) {
	const r = await rig(deckWith("a"));
	const port = new Port();
	const store = new FolderCopyStore(port, DIR, () => 7);
	await store.write({ path: PATH, savedAt: 1, baseHash: hashBytes(r.file.bytes), bytes: copy });
	r.deps.copies = store;
	const told: (KeptCopy | undefined)[] = [];
	r.ui.copyUnreadable = (kept?: KeptCopy) => void told.push(kept);
	/* The next change and everything that is written because of it. */
	const change = async (text: string) => {
		edit(r, "a", text);
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
	};
	return { ...r, port, store, told, change };
}

describe("F09 a copy that cannot be read", () => {
	it("F09 damaged: it is moved aside with its bytes and marker, and the person is told where", async () => {
		const w = await world();
		expect(await w.doc.offer()).toBeNull();
		expect(w.told).toEqual([{ at: `${KEPT}.deck`, moved: true }]);
		expect(w.port.files.get(`${KEPT}.deck`)).toBe(DAMAGED);
		expect(w.port.files.get(`${KEPT}.json`)).toContain(PATH);
		expect([...w.port.files.keys()].filter((k) => k.startsWith(SLOT))).toEqual([]);
		expect(w.ui.restoreAsked).toHaveLength(0);
	});

	it("F09 later changes get a copy of their own, and neither saving nor giving them up removes the kept one", async () => {
		const w = await world();
		await w.doc.offer();
		await w.change("new");
		expect(await deckFromBytes(w.port.files.get(`${SLOT}.deck`) as ArrayBuffer)).toEqual(deckWith("a", "new"));
		expect(await w.doc.save()).toBe("saved");
		await w.doc.idle();
		expect(w.port.files.has(`${SLOT}.deck`)).toBe(false);
		await w.change("newer");
		await w.doc.discard();
		expect(w.port.files.has(`${SLOT}.deck`)).toBe(false);
		expect(w.port.files.get(`${KEPT}.deck`)).toBe(DAMAGED);
		expect(await listCopies(w.port, DIR)).toEqual([]);
	});

	it("F09 more than the ceiling for copies (another file put in its place): not unpacked into the tab, kept aside", async () => {
		const bomb = await bytesOf(deckWith("x".repeat(20_000)));
		const w = await world(bomb);
		w.deps.limits = { copy: { jsonMax: 4000, totalMax: 4000 } };
		expect(await w.doc.offer()).toBeNull();
		expect(w.told).toEqual([{ at: `${KEPT}.deck`, moved: true }]);
		expect(w.port.files.get(`${KEPT}.deck`)).toBe(bomb);
	});

	it("F09 a marker file cut short: the deck beside it is kept, not written over", async () => {
		const w = await world(await bytesOf(deckWith("old edits")));
		w.port.files.set(`${SLOT}.json`, '{"format":1,"pa');
		expect(await w.doc.offer()).toBeNull();
		await w.change("new");
		expect(await deckFromBytes(w.port.files.get(`${KEPT}.deck`) as ArrayBuffer)).toEqual(deckWith("old edits"));
	});

	it("F09 not enough memory to read it: it is moved without being read", async () => {
		const w = await world(await bytesOf(deckWith("old edits")));
		w.port.failReadBinary = true;
		expect(await w.doc.offer()).toBeNull();
		expect(w.told).toEqual([{ at: `${KEPT}.deck`, moved: true }]);
		expect(await deckFromBytes(w.port.files.get(`${KEPT}.deck`) as ArrayBuffer)).toEqual(deckWith("old edits"));
	});

	it("F09 cannot be moved: told so, and nothing writes over it or removes it", async () => {
		const w = await world();
		w.port.failRename = [".deck"];
		expect(await w.doc.offer()).toBeNull();
		expect(w.told).toEqual([{ at: `${SLOT}.deck`, moved: false }]);
		const marker = w.port.files.get(`${SLOT}.json`);
		const untouched = () => {
			expect(w.port.files.get(`${SLOT}.deck`)).toBe(DAMAGED);
			expect(w.port.files.get(`${SLOT}.json`)).toBe(marker);
		};
		await w.change("new");
		untouched();
		await w.change("a"); // back to two texts, still different from the file
		expect(await w.doc.save()).toBe("saved");
		await w.doc.idle();
		untouched();
		await w.change("more");
		await w.doc.discard();
		untouched();
		await w.change("yet more");
		await w.doc.shutdown();
		untouched();
	});

	it("F09 cannot be moved: undoing back to the saved state does not remove it either", async () => {
		const w = await world();
		w.port.failRename = [".deck"];
		await w.doc.offer();
		await w.change("new");
		w.editor.deck = deckWith("a");
		w.doc.changed();
		w.timers.run(LOOK_MS);
		await w.doc.idle();
		expect(w.port.files.get(`${SLOT}.deck`)).toBe(DAMAGED);
	});

	it("F09 the next open tries again, and once it could be moved copies are kept as usual", async () => {
		const w = await world();
		w.port.failRename = [".deck"];
		await w.doc.offer();
		w.port.failRename = [];
		w.editor.deck = deckWith("a");
		w.doc.begin(w.file.bytes);
		await w.doc.offer();
		expect(w.told.map((k) => k?.moved)).toEqual([false, true]);
		await w.change("new");
		expect(await deckFromBytes(w.port.files.get(`${SLOT}.deck`) as ArrayBuffer)).toEqual(deckWith("a", "new"));
	});

	it("F09 once the person has taken the stuck files away, the next open keeps copies again", async () => {
		const w = await world();
		w.port.failRename = [".deck"];
		await w.doc.offer();
		w.port.files.clear();
		w.editor.deck = deckWith("a");
		w.doc.begin(w.file.bytes);
		expect(await w.doc.offer()).toBeNull();
		await w.change("new");
		expect(await deckFromBytes(w.port.files.get(`${SLOT}.deck`) as ArrayBuffer)).toEqual(deckWith("a", "new"));
	});

	it("F09 a read that fails with no deck file there is nothing to tell about, and copies are kept as usual", async () => {
		const w = await world();
		w.port.files.delete(`${SLOT}.deck`);
		w.store.read = () => Promise.reject(new Error("folder busy"));
		expect(await w.doc.offer()).toBeNull();
		expect(w.told).toEqual([]);
		await w.change("new");
		expect(w.port.files.has(`${SLOT}.deck`)).toBe(true);
	});

	it("F09 a store that cannot move copies leaves it where it is", async () => {
		const r = await rig(deckWith("a"));
		const copy = { path: PATH, savedAt: 1, baseHash: "h", bytes: DAMAGED };
		r.copies.copy = copy;
		await r.doc.offer();
		edit(r, "b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(await r.doc.save()).toBe("saved");
		expect(r.copies.copy).toBe(copy);
		expect(r.copies.clears).toBe(0);
	});

	it("F09 the tab is gone before the read fails: nothing is moved, the next open deals with it", async () => {
		const w = await world();
		let fail: (e: Error) => void = () => undefined;
		let reading = false;
		w.port.readBinary = () => ((reading = true), new Promise<ArrayBuffer>((_, rej) => (fail = rej)));
		const asking = w.doc.offer();
		await until(() => reading);
		await w.doc.shutdown();
		fail(new Error("gone"));
		expect(await asking).toBeNull();
		expect(w.told).toEqual([]);
		expect(w.port.files.get(`${SLOT}.deck`)).toBe(DAMAGED);
	});

	it("F09 read but not showable: the same, asked for by the tab", async () => {
		const w = await world(await bytesOf(deckWith("kept")));
		const got = await w.doc.offer();
		expect(got).not.toBeNull();
		expect(await w.doc.restoreFailed(new Error("cannot show"))).toBe(true);
		expect(w.told).toEqual([{ at: `${KEPT}.deck`, moved: true }]);
	});
});

describe("F09 moving a copy aside in the folder", () => {
	const write = (store: FolderCopyStore, n: number) => store.write({ path: PATH, savedAt: n, baseHash: "h", bytes: new Uint8Array([n]).buffer });

	it("F09 a second one in the same millisecond gets a name of its own", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR, () => 7);
		await write(store, 1);
		expect(await store.setAside(PATH)).toBe(`${KEPT}.deck`);
		await write(store, 2);
		expect(await store.setAside(PATH)).toBe(`${KEPT}-1.deck`);
		expect(new Uint8Array(port.files.get(`${KEPT}.deck`) as ArrayBuffer)[0]).toBe(1);
		await store.clear(PATH);
		expect(port.files.size).toBe(4);
	});

	it("F09 says where the copy of a deck is, and has nothing to move when there is no deck file", async () => {
		const store = new FolderCopyStore(new Port(), DIR, () => 7);
		expect(store.location(PATH)).toBe(`${SLOT}.deck`);
		expect(await store.setAside(PATH)).toBeNull();
	});

	it("F09 the deck file cannot be moved: an error, and nothing has moved", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR, () => 7);
		await write(store, 1);
		port.failRename = [".deck"];
		await expect(store.setAside(PATH)).rejects.toThrow("locked");
		expect([...port.files.keys()].sort()).toEqual([`${SLOT}.deck`, `${SLOT}.json`]);
	});

	it("F09 only the marker cannot be moved: the edits are still out of the way", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR, () => 7);
		await write(store, 1);
		port.failRename = [".json"];
		expect(await store.setAside(PATH)).toBe(`${KEPT}.deck`);
		expect(await store.read(PATH)).toBeNull();
	});

	it("F09 a folder that cannot rename says so instead of losing anything", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR, () => 7);
		await write(store, 1);
		(port as FilePort).rename = undefined;
		await expect(store.setAside(PATH)).rejects.toThrow("rename");
		expect(port.files.size).toBe(2);
	});
});
