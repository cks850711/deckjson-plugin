import { beforeAll, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { followRenames } from "../../src/shell/follow-renames";
import { hashText } from "../../src/shell/hash";
import { remindLeftovers, type LeftoverInfo } from "../../src/shell/leftovers";
import { FolderCopyStore, listCopies, type WorkingCopy } from "../../src/shell/working-copy";
import { CopyFolder, type Cut } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, settle } from "./doc-rig";

// F12: the working copy goes with its deck when the deck, or a folder it is in, gets another name or place.

const DIR = "rec";
const A = "Notes/a.deck";
const B = "Notes/b.deck";
const never = () => true;
const slot = (path: string) => `${DIR}/copy-${hashText(path)}`;

const decks = new Map<string, ArrayBuffer>();
beforeAll(async () => {
	for (const text of ["one", "two", "three"]) decks.set(text, await bytesOf(deckWith(text)));
});
const copy = (path: string, text: string): WorkingCopy => ({ path, savedAt: 1000 + text.length, baseHash: `h-${text}`, bytes: decks.get(text) as ArrayBuffer });
const textOf = async (c: { bytes: ArrayBuffer } | null) => (c ? ((await deckFromBytes(c.bytes)) as { pages: { elements: { text: string }[] }[] }).pages[0]?.elements.at(-1)?.text : null);

/** A vault that renames as Obsidian 1.13.7 does: the path of the file changes and the event follows at once; for a
 *  folder there is one event for the folder and then one for every file in it. */
function vault(folder: CopyFolder, paths: string[]) {
	interface F { path: string }
	const files = paths.map((path): F => ({ path }));
	const listeners: ((file: F, oldPath: string) => void)[] = [];
	const events: (() => void)[] = [];
	const store = new FolderCopyStore(folder, DIR, () => 7);
	const at = (path: string) => files.find((f) => f.path === path) ?? null;
	const app = { vault: { on: (_: string, fn: (file: F, oldPath: string) => void) => (listeners.push(fn), {}), getAbstractFileByPath: at } };
	followRenames({ app, registerEvent: () => void events.push(() => undefined) } as never, store);
	expect(events).toHaveLength(1); // taken off again when the plugin unloads
	const tell = (file: F, to: string) => {
		const old = file.path;
		file.path = to;
		for (const fn of listeners) fn(file, old);
	};
	return {
		store,
		file: (path: string) => at(path) as F,
		add: (path: string) => void files.push({ path }),
		remove: (path: string) => void files.splice(files.findIndex((f) => f.path === path), 1),
		rename: (from: string, to: string) => tell(at(from) as F, to),
		renameFolder(from: string, to: string) {
			tell({ path: from }, to);
			for (const f of files) if (f.path.startsWith(`${from}/`)) tell(f, to + f.path.slice(from.length));
		},
	};
}

describe("F12 a deck that is not open", () => {
	it("F12 renamed: its copy is found under the new name with its time and base, and nothing is left at the old one", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		await v.store.write(copy(A, "one"));
		v.rename(A, B);
		expect(await v.store.read(B)).toEqual({ ...copy(A, "one"), path: B });
		expect(await v.store.read(A)).toBeNull();
		expect([...folder.files.keys()].every((k) => k.startsWith(slot(B)))).toBe(true);
		expect(await listCopies(folder, DIR)).toEqual([{ path: B, savedAt: 1003 }]);
	});

	it("F12 in a folder that is renamed or moved: every deck in it keeps its copy", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, ["Talks/x/a.deck", "Talks/b.deck", "Other/c.deck"]);
		await v.store.write(copy("Talks/x/a.deck", "one"));
		await v.store.write(copy("Talks/b.deck", "two"));
		await v.store.write(copy("Other/c.deck", "three"));
		v.renameFolder("Talks", "Archive/Talks 2026");
		expect(await textOf(await v.store.read("Archive/Talks 2026/x/a.deck"))).toBe("one");
		expect(await textOf(await v.store.read("Archive/Talks 2026/b.deck"))).toBe("two");
		expect(await textOf(await v.store.read("Other/c.deck"))).toBe("three");
		expect((await listCopies(folder, DIR)).map((c) => c.path).sort()).toEqual(["Archive/Talks 2026/b.deck", "Archive/Talks 2026/x/a.deck", "Other/c.deck"]);
	});

	it("F12 a copy written by 0.2.0 goes along too", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		folder.files.set(`${slot(A)}.deck`, decks.get("one") as ArrayBuffer);
		folder.files.set(`${slot(A)}.json`, JSON.stringify({ format: 1, path: A, savedAt: 5, baseHash: "h" }));
		v.rename(A, B);
		expect(await v.store.read(B)).toMatchObject({ path: B, savedAt: 5, baseHash: "h" });
		expect(folder.files.size).toBe(2);
	});

	it("F12 two decks that change names keep each its own", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A, B]);
		await v.store.write(copy(A, "one"));
		await v.store.write(copy(B, "two"));
		v.rename(A, "Notes/tmp.deck");
		v.rename(B, A);
		v.rename("Notes/tmp.deck", B);
		expect(await textOf(await v.store.read(A))).toBe("two");
		expect(await textOf(await v.store.read(B))).toBe("one");
		expect(folder.files.size).toBe(4);
	});

	it("F12 only the case of the name changes", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		await v.store.write(copy(A, "one"));
		v.rename(A, "Notes/A.deck");
		expect(await textOf(await v.store.read("Notes/A.deck"))).toBe("one");
		expect(folder.files.size).toBe(2);
	});

	it("F12 a deck without a copy, a note or a folder: the plugin's folder is not touched", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A, "Notes/n.md"]);
		v.rename(A, B);
		v.rename("Notes/n.md", "Notes/m.md");
		v.renameFolder("Notes", "Texts");
		await v.store.read(A);
		expect(folder.steps).toEqual([]);
	});
});

describe("F12 the new name already has a copy of another deck, one that was deleted", () => {
	it("F12 neither is written over: the other one is kept under a free name and asked about at the next start", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A, B, "Notes/b (1).deck"]);
		await v.store.write(copy(A, "one"));
		await v.store.write(copy(B, "two"));
		v.remove(B);
		v.rename(A, B);
		expect(await textOf(await v.store.read(B))).toBe("one");
		const asked: LeftoverInfo[] = [];
		await remindLeftovers({
			list: () => listCopies(folder, DIR),
			read: (p) => v.store.read(p),
			clear: (p) => v.store.clear(p),
			exists: (p) => v.file(p) !== null,
			openPaths: () => [],
			now: () => 2000,
			openDeck: () => Promise.resolve(),
			recover: () => Promise.reject(new Error("not asked for")),
			ui: { ask: (info) => (asked.push(info), Promise.resolve("later")), unreadable: () => undefined, recovered: () => undefined },
		});
		expect(asked).toMatchObject([{ path: "Notes/b (2).deck", missing: true }]);
		expect(await textOf(await v.store.read("Notes/b (2).deck"))).toBe("two");
	});

	it("F12 also when the renamed deck has no copy of its own: it must not be offered the other one's edits", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		await v.store.write(copy(B, "two"));
		v.rename(A, B);
		expect(await v.store.read(B)).toBeNull();
		expect(await textOf(await v.store.read("Notes/b (1).deck"))).toBe("two");
	});

	it("F12 the other one cannot be read: it is kept aside as it is", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		await v.store.write(copy(A, "one"));
		await v.store.write(copy(B, "two"));
		const damaged = new Uint8Array([1, 2, 3]).buffer;
		folder.files.set(`${slot(B)}.deck`, damaged);
		v.rename(A, B);
		expect(await textOf(await v.store.read(B))).toBe("one");
		expect(folder.files.get(`${DIR}/kept-${hashText(B)}-7.deck`)).toBe(damaged);
	});
});

describe("F12 something goes wrong on the way", () => {
	it("F12 the app is gone at any step: both decks' edits can still be read somewhere, whole", async () => {
		for (const how of ["before", "half", "after"] as Cut[]) {
			for (let step = 0; ; step++) {
				const folder = new CopyFolder();
				const store = new FolderCopyStore(folder, DIR);
				await store.write(copy(A, "one"));
				await store.write(copy(B, "two"));
				folder.stopAt(step, how);
				await store.move(A, B, never).catch(() => undefined);
				if (!folder.stopped) {
					expect(step).toBeGreaterThan(5);
					break;
				}
				folder.restart();
				const again = new FolderCopyStore(folder, DIR);
				const texts = new Set<unknown>();
				for (const { path } of await listCopies(folder, DIR)) texts.add(await textOf(await again.read(path)));
				expect(texts, `${how} ${String(step)}`).toEqual(new Set(["one", "two"]));
			}
		}
	});

	it("F12 the copy cannot be read or the disk is full: it stays where it was", async () => {
		const folder = new CopyFolder();
		const v = vault(folder, [A]);
		await v.store.write(copy(A, "one"));
		const had = new Map(folder.files);
		folder.refuse = ".deck";
		v.rename(A, B);
		await settle();
		folder.refuse = null;
		expect(folder.files).toEqual(had);
		folder.stopAt(0, "half", false);
		await expect(v.store.move(A, B, never)).rejects.toThrow();
		folder.restart();
		expect(folder.files).toEqual(had);
		expect(await textOf(await v.store.read(A))).toBe("one");
	});
});

describe("F12 a deck that is open with unsaved edits", () => {
	async function open(paths = [A]) {
		const folder = new CopyFolder();
		const v = vault(folder, paths);
		const file = v.file(A);
		const r = await rig(deckWith("saved"));
		r.deps.copies = v.store;
		r.deps.path = () => file.path;
		const change = (text: string) => {
			edit(r, text);
			r.doc.changed();
			r.timers.run(LOOK_MS);
		};
		/** Opens the deck again in a new tab, as it is on the disk now. */
		const reopen = async () => {
			const next = await rig(deckWith("saved"));
			next.deps.copies = new FolderCopyStore(folder, DIR);
			next.deps.path = () => file.path;
			return { ...next, offered: await next.doc.offer() };
		};
		return { ...r, folder, v, change, reopen };
	}

	it("F12 renamed after the copy was written, edited again, closed: the last edits are offered under the new name only", async () => {
		const t = await open();
		t.change("first");
		t.timers.run(COPY_MS);
		await t.doc.idle();
		t.v.rename(A, B);
		t.change("last");
		await t.doc.shutdown();
		expect((await t.reopen()).offered?.deck).toEqual(deckWith("last"));
		expect((await listCopies(t.folder, DIR)).map((c) => c.path)).toEqual([B]);
		expect(t.folder.files.size).toBe(2);
	});

	it("F12 renamed at any moment while the copy is being written: one copy, under the new name, with the last edits", async () => {
		for (let wait = 0; wait < 40; wait++) {
			const t = await open();
			t.change("first");
			t.timers.run(COPY_MS);
			await t.doc.idle();
			t.change("last");
			t.timers.run(COPY_MS);
			for (let i = 0; i < wait; i++) await (wait % 2 ? Promise.resolve() : settle(0));
			t.v.rename(A, B);
			await t.doc.idle();
			expect((await t.reopen()).offered?.deck, `after ${String(wait)}`).toEqual(deckWith("last"));
			expect((await listCopies(t.folder, DIR)).map((c) => c.path), `after ${String(wait)}`).toEqual([B]);
		}
	});

	it("F12 renamed and then saved: no copy is left under either name", async () => {
		const t = await open();
		t.change("first");
		t.timers.run(COPY_MS);
		await t.doc.idle();
		t.v.rename(A, B);
		expect(await t.doc.save()).toBe("saved");
		await t.doc.idle();
		expect(await t.v.store.read(B)).toBeNull();
		expect(t.folder.files.size).toBe(0);
	});

	it("F12 renamed while the tab asks whether to restore: no removes the copy, yes keeps it", async () => {
		for (const answer of [true, false]) {
			const t = await open();
			await t.v.store.write(copy(A, "one"));
			let say: (yes: boolean) => void = () => undefined;
			t.ui.restoreAnswer = new Promise((r) => (say = r));
			const offered = t.doc.offer();
			while (t.ui.restoreAsked.length === 0) await settle(1);
			t.v.rename(A, B);
			say(answer);
			expect((await offered)?.deck ?? null).toEqual(answer ? deckWith("one") : null);
			await t.v.store.read(A);
			expect(t.folder.files.size).toBe(answer ? 2 : 0);
		}
	});

	it("F12 deleted: the copy stays, and is asked about at the next start", async () => {
		const t = await open();
		t.change("first");
		t.v.remove(A);
		await t.doc.shutdown();
		expect(await listCopies(t.folder, DIR)).toMatchObject([{ path: A }]);
	});
});
