import { beforeAll, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies, type WorkingCopy } from "../../src/shell/working-copy";
import { CopyFolder, type Cut } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, settle } from "./doc-rig";

// F12: a path does not say whose the copy under it is. Every tab writes, reads and removes only its own copy, also
// when its deck was deleted and another one has the path now.

const A = "Notes/a.deck";
const B = "Notes/b.deck";
const B1 = "Notes/b (1).deck";
const C = "Notes/c.deck";
const slot = (path: string) => `rec/copy-${hashText(path)}`;

const decks = new Map<string, ArrayBuffer>();
beforeAll(async () => {
	for (const text of ["one", "two", "three"]) decks.set(text, await bytesOf(deckWith(text)));
});
const copy = (path: string, text: string, savedAt = 5): WorkingCopy => ({ path, savedAt, baseHash: `h-${text}`, bytes: decks.get(text) as ArrayBuffer });
const textIn = (deck: unknown) => (deck as { pages: { elements: { text: string }[] }[] }).pages[0]?.elements[0]?.text;

function world(files: string[] = []) {
	const folder = new CopyFolder();
	const there = new Set(files);
	const free = (path: string) => !there.has(path);
	const store = new FolderCopyStore(folder, "rec", () => 7, { free });
	/** A tab on the deck at `path`; its deck may be deleted, then it goes on saying that path. */
	const open = async (path: string, saved = `saved ${path}`) => {
		const t = await rig(deckWith(saved));
		const file = { path };
		t.deps.copies = store;
		t.deps.path = () => file.path;
		const offered = await t.doc.offer();
		const type = async (text: string, wait = COPY_MS) => {
			edit(t, text);
			t.doc.changed();
			t.timers.run(LOOK_MS);
			t.timers.run(wait);
			await t.doc.idle();
		};
		return { ...t, deck: file, offered, type };
	};
	const rename = (from: string, to: string, tab?: { deck: { path: string } }) => {
		there.delete(from);
		there.add(to);
		if (tab) tab.deck.path = to;
		return store.move(from, to, free);
	};
	/** What is kept, as "path: text". */
	const all = async () => {
		const found: string[] = [];
		for (const { path } of await listCopies(folder, "rec")) {
			const c = await store.read(path);
			found.push(`${path}: ${String(c && textIn(await deckFromBytes(c.bytes)))}`);
		}
		return found.sort();
	};
	return { folder, store, there, open, rename, all };
}

describe("F12 tabs of deleted decks whose path another deck has now", () => {
	it("F12 two of them, one after the other: all three decks' last edits are kept, each once", async () => {
		const w = world([A, B, C]);
		const [a, b, c] = [await w.open(A), await w.open(B), await w.open(C)];
		await a.type("a1");
		await b.type("b1");
		await c.type("c1");
		w.there.delete(B);
		await w.rename(A, B, a);
		w.there.delete(B);
		await w.rename(C, B, c);
		await b.type("b2");
		await a.type("a2");
		await c.type("c2");
		expect(await w.all()).toEqual([`${B1}: b2`, "Notes/b (2).deck: a2", `${B}: c2`].sort());
		await b.doc.discard();
		await a.doc.shutdown();
		expect(await w.all()).toEqual(["Notes/b (2).deck: a2", `${B}: c2`].sort());
		expect(w.folder.files.size).toBe(4);
	});

	it("F12 a deck renamed on and on over the paths of deleted ones: every tab keeps its own", async () => {
		const w = world([A, B, C]);
		const [a, b, c] = [await w.open(A), await w.open(B), await w.open(C)];
		await a.type("a1");
		await b.type("b1");
		await c.type("c1");
		w.there.delete(B);
		w.there.delete(C);
		const moves = [w.rename(A, B, a), w.rename(B, C, a)];
		await Promise.all([...moves, b.type("b2"), c.type("c2"), a.type("a2")]);
		expect(await w.all()).toEqual([`${B1}: b2`, "Notes/c (1).deck: c2", `${C}: a2`].sort());
		await a.doc.shutdown();
		expect(textIn((await w.open(C)).offered?.deck)).toBe("a2");
	});

	it("F12 renamed while it is being saved: its copy goes, the other tab's stays", async () => {
		for (const wait of [0, 1, 2, 5, 20]) {
			const w = world([A, B]);
			const [a, b] = [await w.open(A), await w.open(B)];
			await a.type("a1");
			await b.type("b1");
			w.there.delete(B);
			const write = a.file.write;
			a.deps.file.write = (bytes) => settle(3).then(() => write(bytes));
			const saving = a.doc.save();
			if (wait) await settle(wait);
			await w.rename(A, B, a);
			expect(await saving).toBe("saved");
			await a.doc.idle();
			expect(await w.all(), `after ${String(wait)} ms`).toEqual([`${B1}: b1`]);
		}
	});

	it("F12 it had no copy yet when the other deck came: its first one does not go under the path of that deck", async () => {
		for (const theirs of [true, false]) {
			const w = world([A, B]);
			const b = await w.open(B);
			if (theirs) await w.store.write(copy(A, "one"));
			w.there.delete(B);
			await w.rename(A, B);
			await b.type("b1");
			expect(await w.all()).toEqual(theirs ? [`${B1}: b1`, `${B}: one`] : [`${B1}: b1`]);
		}
	});

	it("F12 it is asked whether to restore meanwhile: the answer is about its own copy", async () => {
		for (const answer of [true, false]) {
			const w = world([A, B]);
			await w.store.write(copy(A, "one"));
			await w.store.write(copy(B, "two"));
			const t = await rig(deckWith("saved"));
			t.deps.copies = w.store;
			t.deps.path = () => B;
			let say: (yes: boolean) => void = () => undefined;
			t.ui.restoreAnswer = new Promise((r) => (say = r));
			const offered = t.doc.offer();
			while (t.ui.restoreAsked.length === 0) await settle(1);
			w.there.delete(B);
			await w.rename(A, B);
			say(answer);
			expect(textIn((await offered)?.deck ?? deckWith("none"))).toBe(answer ? "two" : "none");
			expect(await w.all()).toEqual(answer ? [`${B1}: two`, `${B}: one`] : [`${B}: one`]);
			/* What was read cannot be shown: it is moved aside, and again only its own. */
			expect(await t.doc.restoreFailed(new Error("cannot draw"))).toBe(true);
			expect(await w.all()).toEqual([`${B}: one`]);
			expect(w.folder.files.has(`rec/kept-${hashText(B1)}-7.deck`)).toBe(answer);
		}
	});

	it("F12 the app is gone, or one write fails, at any step: both decks' edits are still there", async () => {
		for (const dead of [true, false]) for (const how of ["before", "half", "after"] as Cut[]) for (let step = 0; ; step++) {
			const w = world([A, B]);
			await w.store.write(copy(A, "one"));
			const b = await w.open(B);
			await b.type("b1");
			w.there.delete(B);
			w.folder.stopAt(step, how, dead);
			await w.rename(A, B).catch(() => undefined);
			await b.type("b2");
			if (!w.folder.stopped) {
				expect(step).toBeGreaterThan(10);
				break;
			}
			w.folder.restart();
			if (!dead) await b.doc.shutdown();
			const texts = (await w.all()).join();
			expect(texts, `${how} ${String(step)}`).toContain(": one");
			expect(texts, `${how} ${String(step)}`).toMatch(dead ? /: b[12]/ : /: b2/);
		}
	});

	it("F12 the deck comes from the very name the other copy would get: it does not take that along", async () => {
		const w = world([B1, "Notes/x.deck"]);
		await w.store.write(copy(B, "two"));
		await w.rename(B1, B);
		expect(await w.all()).toEqual(["Notes/b (2).deck: two"]);
		/* The same while that deck's own renaming is still in the line behind. */
		const v = world([B1, "Notes/x.deck"]);
		await v.store.write(copy(B, "two"));
		await Promise.all([v.rename("Notes/x.deck", B), v.rename(B1, "Notes/y.deck")]);
		expect(await v.all()).toEqual(["Notes/b (2).deck: two"]);
	});

	it("F12 a deck is opened that has the very name its copy got: that deck is not offered it", async () => {
		const w = world([A, B]);
		const b = await w.open(B);
		await b.type("b1");
		w.there.delete(B);
		await w.rename(A, B);
		w.there.add(B1);
		expect((await w.open(B1)).offered).toBeNull();
		await b.type("b2");
		expect(await w.all()).toEqual(["Notes/b (1) (1).deck: b2"]);
	});
});

describe("F12 a tab and a copy that is not its own", () => {
	it("F12 a copy it has never read is in the way: its own goes to a path without file, copy or tab", async () => {
		const w = world([A, B, B1]);
		await w.store.write(copy(B, "one"));
		await w.store.write(copy("Notes/b (2).deck", "two"));
		await w.store.read("Notes/b (3).deck", {}); // a tab there, nothing kept yet
		const tab = {};
		await w.store.write(copy(B, "three"), tab);
		await w.store.write(copy(B, "three", 6), tab);
		expect(await w.all()).toEqual(["Notes/b (2).deck: two", "Notes/b (4).deck: three", `${B}: one`].sort());
		expect(w.store.location(B, tab)).toBe(`${slot("Notes/b (4).deck")}-2.deck`);
		await w.store.clear(B, {});
		expect(await w.store.setAside(B, {})).toBeNull();
		await w.store.clear(B, tab);
		expect(await w.all()).toEqual(["Notes/b (2).deck: two", `${B}: one`].sort());
	});

	it("F12 a tab that is closing writes after the deck was opened again: neither copy is written over", async () => {
		const w = world([B]);
		const [old, next] = [{}, {}];
		await w.store.write(copy(B, "one"), old);
		expect(await w.store.read(B, next)).not.toBeNull();
		expect([w.store.holds(old), w.store.holds(next)]).toEqual([false, true]);
		await w.store.clear(B, old);
		expect(await w.store.setAside(B, old)).toBeNull();
		expect(await w.all()).toEqual([`${B}: one`]);
		await w.store.write(copy(B, "two"), old);
		await w.store.write(copy(B, "three"), next);
		expect(await w.all()).toEqual([`${B1}: two`, `${B}: three`].sort());
	});

	it("F12 what a failed write left behind is no copy: the next one goes to the deck's own path", async () => {
		const w = world([B]);
		const b = await w.open(B);
		const remove = w.folder.remove.bind(w.folder);
		w.folder.remove = () => Promise.reject(new Error("EBUSY"));
		w.folder.stopAt(1, "half", false); // 0 makes the folder
		await b.type("b1");
		expect(b.ui.copyFailures).toHaveLength(1);
		expect([...w.folder.files.keys()]).toEqual([`${slot(B)}.deck`]);
		w.folder.restart();
		w.folder.remove = remove;
		await b.type("b2");
		expect(await w.all()).toEqual([`${B}: b2`]);
	});

	it("F12 a copy written by 0.2.0 is the tab's once it was read: written over, and removed when the edits are given up", async () => {
		for (const how of ["edit", "discard", "no"]) {
			const w = world([B]);
			w.folder.files.set(`${slot(B)}.deck`, decks.get("one") as ArrayBuffer);
			w.folder.files.set(`${slot(B)}.json`, JSON.stringify({ format: 1, path: B, savedAt: 5, baseHash: "h" }));
			const t = await rig(deckWith("saved"));
			t.deps.copies = w.store;
			t.deps.path = () => B;
			t.ui.restoreAnswer = how !== "no";
			const offered = await t.doc.offer();
			expect(textIn(offered?.deck ?? deckWith("none"))).toBe(how === "no" ? "none" : "one");
			if (offered) {
				t.editor.deck = offered.deck as never;
				t.doc.restored(offered);
			}
			if (how === "discard") await t.doc.discard();
			await t.doc.shutdown();
			expect(await w.all()).toEqual(how === "edit" ? [`${B}: one`] : []);
			expect(w.folder.files.size).toBe(how === "edit" ? 2 : 0);
		}
	});
});

describe("F12 the start-up question about a copy", () => {
	it("F12 a tab that is closed has no copy any more: the answer about it counts", async () => {
		const w = world([B]);
		const b = await w.open(B);
		await b.type("b1");
		await b.doc.shutdown();
		await w.store.clearSame((await w.store.read(B)) as WorkingCopy);
		expect(await w.all()).toEqual([]);
	});

	it("F12 only the copy that was asked about is removed, and none that a tab has", async () => {
		const w = world();
		await w.store.write(copy(B, "one"));
		const asked = (await w.store.read(B)) as WorkingCopy;
		await w.store.write(copy(B, "one", 6));
		await w.store.clearSame(asked);
		await w.store.clearSame({ ...asked, savedAt: 6, baseHash: "other" });
		await w.store.clearSame({ ...asked, savedAt: 6, bytes: decks.get("two") as ArrayBuffer });
		expect(await w.all()).toEqual([`${B}: one`]);
		const tab = {};
		const now = (await w.store.read(B, tab)) as WorkingCopy;
		await w.store.clearSame(now);
		expect(await w.all()).toEqual([`${B}: one`]);
		await w.store.release(tab);
		await w.store.clearSame(now);
		expect(await w.all()).toEqual([]);
	});
});
