import { describe, expect, it } from "vitest";
import { hashText } from "../../src/shell/hash";
import { A, B, B1, copy, slot, world } from "./copy-world";

describe("F12 something cannot be read or written while a deck is renamed", () => {
	it("F12 the disk is full: both copies stay, and what the tab of the deck keeps later is over neither", async () => {
		const w = world([A, B]);
		const a = await w.open(A);
		await a.type("a1");
		await w.store.write(copy(B, "two"));
		w.there.delete(B);
		const write = w.folder.writeBinary.bind(w.folder);
		w.folder.writeBinary = () => Promise.reject(new Error("ENOSPC"));
		await expect(w.rename(A, B, a)).rejects.toThrow("ENOSPC");
		expect(await w.all()).toEqual([`${A}: a1`, `${B}: two`]);
		expect(w.kept).toEqual([]);
		w.folder.writeBinary = write;
		await a.type("a2");
		expect(await w.all()).toEqual([`${B1}: a2`, `${B}: two`]);
		expect(await a.doc.save()).toBe("saved");
		await a.doc.idle();
		expect(await w.all()).toEqual([`${B}: two`]);
	});

	it("F12 the disk was full and the deck is then saved: the copy under its old name goes", async () => {
		const w = world([A]);
		const a = await w.open(A);
		await a.type("a1");
		w.folder.stopAt(0, "half", false);
		await expect(w.rename(A, B, a)).rejects.toThrow();
		w.folder.restart();
		await a.doc.save();
		await a.doc.idle();
		expect(await w.all()).toEqual([]);
	});

	it("F12 the copy under the new name was made on the very same file, but a tab has it: it stays that tab's", async () => {
		const w = world([A, B]);
		const b = await w.open(B);
		await b.type("b1");
		await w.store.move(A, B, w.free, () => true);
		await b.type("b2");
		expect(await w.all()).toEqual([`${B1}: b2`]);
	});

	it("F12 the copy under the new name cannot be looked at just now: nothing is moved", async () => {
		const w = world([A, B]);
		await w.store.write(copy(A, "one"));
		await w.store.write(copy(B, "two"));
		w.there.delete(B);
		const had = new Map(w.folder.files);
		w.folder.refuse = `${slot(B)}.deck`;
		await expect(w.rename(A, B)).rejects.toThrow("EBUSY");
		w.folder.refuse = null;
		expect(w.folder.files).toEqual(had);
		expect(w.kept).toEqual([]);
	});

	/** Two copies under one path, the later one damaged. */
	async function halfDamaged(w: ReturnType<typeof world>, path: string) {
		await w.store.write(copy(path, "one", 1));
		const remove = w.folder.remove.bind(w.folder);
		w.folder.remove = () => Promise.reject(new Error("EBUSY"));
		await w.store.write(copy(path, "two", 2));
		w.folder.remove = remove;
		const damaged = new Uint8Array([1, 2]).buffer;
		w.folder.files.set(`${slot(path)}-2.deck`, damaged);
		return damaged;
	}

	it("F12 the last copy is damaged and an earlier one is not: the earlier one goes along, the other is kept, and it is said where", async () => {
		const w = world([A]);
		const damaged = await halfDamaged(w, A);
		await w.rename(A, B);
		expect(await w.all()).toEqual([`${B}: one`]);
		const at = `rec/kept-${hashText(A)}-7.deck`;
		expect(w.kept).toEqual([[A, at]]);
		expect(w.folder.files.get(at)).toBe(damaged);
	});

	it("F12 the same with the deck that was at the new name", async () => {
		const w = world([A]);
		await w.store.write(copy(A, "three"));
		await halfDamaged(w, B);
		await w.rename(A, B);
		expect(await w.all()).toEqual([`${B1}: one`, `${B}: three`]);
		expect(w.kept).toEqual([[B, `rec/kept-${hashText(B)}-7.deck`]]);
	});

	it("F12 the only copy is damaged: it stays under the old name and nothing is said yet", async () => {
		const w = world([A]);
		await w.store.write(copy(A, "one"));
		w.folder.files.set(`${slot(A)}.deck`, new Uint8Array([1]).buffer);
		const had = new Map(w.folder.files);
		await expect(w.rename(A, B)).rejects.toThrow("not what was written");
		expect(w.folder.files).toEqual(had);
		expect(w.kept).toEqual([]);
	});

	it("F12 the tab's last copy was damaged and an earlier one took its place: quitting writes the last edits again", async () => {
		const w = world([A]);
		const a = await w.open(A);
		await a.type("a1");
		const remove = w.folder.remove.bind(w.folder);
		w.folder.remove = () => Promise.reject(new Error("EBUSY"));
		await a.type("a2");
		w.folder.remove = remove;
		expect(a.doc.flush()).toBeNull();
		w.folder.files.set(`${slot(A)}-2.deck`, new Uint8Array([1]).buffer);
		await w.rename(A, B, a);
		expect(await w.all()).toEqual([`${B}: a1`]);
		await a.doc.flush();
		expect(await w.all()).toEqual([`${B}: a2`]);
	});
});
