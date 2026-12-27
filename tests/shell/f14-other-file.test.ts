import { describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { hashText } from "../../src/shell/hash";
import { FolderCopyStore } from "../../src/shell/working-copy";
import type { Cut } from "./copy-folder";
import { A, B, B1, C, copy, slot, textIn, world } from "./copy-world";

// F14: a deck is deleted while its tab stays open, and another program puts a file where it was. When that file is
// renamed, the copy of the old tab is not its copy and does not go along.

const C1 = "Notes/c (1).deck";

/** The tab on B.deck with unsaved edits, B.deck deleted, and another file there now. */
async function replaced(files: string[] = []) {
	const w = world([B, ...files]);
	const old = await w.open(B);
	await old.type("b1");
	w.there.delete(B);
	w.there.add(B);
	return { ...w, old };
}

describe("F14 another file at the path of a deleted deck whose tab is open", () => {
	it("F14 it is renamed and opened: it is not asked about the old tab's edits, which stay in the old tab's copy", async () => {
		const w = await replaced();
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${B}: b1`]);
		const c = await w.open(C);
		expect([c.offered, c.ui.restoreAsked]).toEqual([null, []]);
		await c.type("c1");
		await w.old.type("b2");
		expect(await w.all()).toEqual([`${B}: b2`, `${C}: c1`]);
		await c.doc.discard();
		expect(await w.all()).toEqual([`${B}: b2`]);
		await w.old.doc.shutdown();
		expect(await w.all()).toEqual([`${B}: b2`]);
	});

	it("F14 the old tab's edits are given up after the rename: its copy goes, and only that", async () => {
		const w = await replaced();
		await w.rename(B, C);
		const c = await w.open(C);
		await c.type("c1");
		await w.old.doc.discard();
		expect(await w.all()).toEqual([`${C}: c1`]);
		expect(w.folder.files.size).toBe(2);
	});

	it("F14 the first copy of the old tab is still being written when the file is renamed", async () => {
		const w = world([B]);
		const old = { deckPath: () => B };
		await Promise.all([w.store.write(copy(B, "one"), old), w.rename(B, C)]);
		expect(await w.all()).toEqual([`${B}: one`]);
	});

	it("F14 where it goes there is the copy of a third deck: that makes room as before, the old tab's stays", async () => {
		const w = await replaced();
		await w.store.write(copy(C, "three"));
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${B}: b1`, `${C1}: three`]);
		expect((await w.open(C)).offered).toBeNull();
	});

	it("F14 the copy waiting under the new name is the renamed file's own: it stays there", async () => {
		const w = await replaced();
		await w.store.write(copy(C, "three"));
		w.there.delete(B);
		await w.store.move(B, C, w.free, (hash) => hash === "h-three");
		expect(await w.all()).toEqual([`${B}: b1`, `${C}: three`]);
	});

	it("F14 the old tab has no copy, and the one at the path is of the file that is there: that one goes along", async () => {
		const w = world([B]);
		const old = await w.open(B);
		await w.store.write(copy(B, "two"));
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${C}: two`]);
		await old.type("b1");
		expect(await w.all()).toEqual([`${B}: b1`, `${C}: two`]);
	});

	it("F14 both have a tab and edits: each copy stays with its own", async () => {
		const w = world([B]);
		const old = await w.open(B);
		w.there.delete(B);
		w.there.add(B);
		const other = await w.open(B);
		await other.type("o1");
		await old.type("b1");
		expect(await w.all()).toEqual([`${B1}: b1`, `${B}: o1`].sort());
		await w.rename(B, C, other);
		expect(await w.all()).toEqual([`${B1}: b1`, `${C}: o1`].sort());
		await old.type("b2");
		await other.type("o2");
		expect(await w.all()).toEqual([`${B1}: b2`, `${C}: o2`].sort());
	});

	it("F14 the old tab's copy had to make room before, and the file appears where it went: it stays there too", async () => {
		const w = world([A, B]);
		const old = await w.open(B);
		await old.type("b1");
		w.there.delete(B);
		await w.rename(A, B);
		expect(await w.all()).toEqual([`${B1}: b1`]);
		w.there.add(B1);
		await w.rename(B1, C);
		expect(await w.all()).toEqual([`${B1}: b1`]);
		expect((await w.open(C)).offered).toBeNull();
		await old.type("b2");
		expect(await w.all()).toEqual([`${B1}: b2`]);
	});

	it("F14 the old tab's copy is damaged: it is left to that tab, and the renamed file has nothing to do with it", async () => {
		const w = await replaced();
		w.folder.files.set(`${slot(B)}.deck`, new Uint8Array([1]).buffer);
		await w.rename(B, C);
		expect([...w.folder.files.keys()].sort()).toEqual([`${slot(B)}.deck`, `${slot(B)}.json`]);
		expect(w.kept).toEqual([]);
		expect((await w.open(C)).offered).toBeNull();
	});

	it("F14 the tab is closed and only its copy was left: it goes along, being the only trace of what was there", async () => {
		const w = await replaced();
		await w.old.doc.shutdown();
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${C}: b1`]);
	});

	it("F14 the app is gone, or one step fails, at any step of the rename: both copies are still there", async () => {
		for (const dead of [true, false]) for (const how of ["before", "half", "after"] as Cut[]) for (let step = 0; ; step++) {
			const w = await replaced();
			await w.store.write(copy(C, "three"));
			w.folder.stopAt(step, how, dead);
			await w.rename(B, C).catch(() => undefined);
			if (!w.folder.stopped) {
				expect(step).toBeGreaterThan(3);
				break;
			}
			w.folder.restart();
			const texts = (await w.all()).join();
			expect(texts, `${how} ${String(step)}`).toContain(`${B}: b1`);
			expect(texts, `${how} ${String(step)}`).toContain(": three");
		}
	});
});

describe("F14 a tab whose own deck is renamed", () => {
	it("F14 there and back, or on, before the first move has begun: the copy follows to where the deck is", async () => {
		for (const [names, end] of [[[B, A], A], [[B, C], C], [[B, A, C], C], [[B, A, B, A], A]] as [string[], string][]) {
			const w = world([A]);
			const a = await w.open(A);
			await a.type("a1");
			let at = A;
			const moves = names.map((to) => {
				const move = w.rename(at, to, a);
				at = to;
				return move;
			});
			await Promise.all(moves);
			expect(await w.all(), names.join()).toEqual([`${end}: a1`]);
			await a.type("a2");
			expect(await w.all(), names.join()).toEqual([`${end}: a2`]);
			expect(w.folder.files.size).toBe(2);
		}
	});

	it("F14 its copy could not be moved, and another file comes to the old path and is renamed: the copy stays, and goes on with the tab", async () => {
		const w = world([A]);
		const a = await w.open(A);
		await a.type("a1");
		w.folder.stopAt(0, "before", false);
		await expect(w.rename(A, B, a)).rejects.toThrow();
		w.folder.restart();
		w.there.add(A);
		await w.rename(A, C);
		expect(await w.all()).toEqual([`${A}: a1`]);
		expect((await w.open(C)).offered).toBeNull();
		await a.type("a2");
		expect(await w.all()).toEqual([`${B}: a2`]);
		expect(w.folder.files.size).toBe(2);
	});

	it("F14 it was closed and opened again just before: it is still known", async () => {
		const w = world([B]);
		const tab = { deckPath: () => B };
		await w.store.write(copy(B, "one"), tab);
		const gone = w.store.release(tab);
		await Promise.all([gone, w.store.read(B, tab)]);
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${B}: one`]);
	});

	it("F14 its copy is not at its path, because the old tab's is there: it is found again under the new name", async () => {
		const w = await replaced();
		const at = { path: B };
		const tab = { deckPath: () => at.path };
		await w.store.write(copy(B, "one"), tab);
		expect(await w.all()).toEqual([`${B1}: one`, `${B}: b1`]);
		at.path = C;
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${B1}: one`, `${B}: b1`]);
		await w.store.write(copy(C, "two"), tab);
		expect(await w.all()).toEqual([`${B}: b1`, `${C}: two`]);
	});

	it("F14 a tab that cannot tell its path, whose copy had to make room: a file renamed from there leaves it", async () => {
		const w = world([A, B]);
		const silent = {};
		await w.store.write(copy(B, "one"), silent);
		w.there.delete(B);
		await w.rename(A, B);
		w.there.add(B1);
		await w.rename(B1, C);
		expect(await w.all()).toEqual([`${B1}: one`]);
	});

	it("F14 a tab that is gone counts no more, and one that cannot tell its path follows the rename", async () => {
		const w = world([B]);
		let asked = 0;
		const tab = { deckPath: () => (asked++, B) };
		await w.store.write(copy(B, "one"), tab);
		await w.store.release(tab);
		await w.rename(B, C);
		expect(await w.all()).toEqual([`${C}: one`]);
		expect(asked).toBe(0);
		const silent = {};
		await w.store.read(C, silent);
		await w.rename(C, A);
		expect([await w.all(), w.store.location(A, silent)]).toEqual([[`${A}: one`], `${slot(A)}.deck`]);
	});
});

it("F14 whose copy it is is not written down: after a restart it is a plain copy of the path it was made for", async () => {
	const w = await replaced();
	await w.rename(B, C);
	const next = new FolderCopyStore(w.folder, "rec");
	expect(textIn(await deckFromBytes((await next.read(B))?.bytes as ArrayBuffer))).toBe("b1");
	expect([...w.folder.files.keys()].every((k) => k.startsWith(`rec/copy-${hashText(B)}`))).toBe(true);
});
