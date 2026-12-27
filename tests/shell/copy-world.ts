/* Several decks with their tabs over one folder of working copies, for the tests of whose copy is whose (F12). */
import { beforeAll } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies, type WorkingCopy } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig } from "./doc-rig";

export const A = "Notes/a.deck";
export const B = "Notes/b.deck";
export const B1 = "Notes/b (1).deck";
export const C = "Notes/c.deck";
export const slot = (path: string): string => `rec/copy-${hashText(path)}`;

export const decks = new Map<string, ArrayBuffer>();
beforeAll(async () => {
	for (const text of ["one", "two", "three"]) decks.set(text, await bytesOf(deckWith(text)));
});
export const copy = (path: string, text: string, savedAt = 5): WorkingCopy => ({ path, savedAt, baseHash: `h-${text}`, bytes: decks.get(text) as ArrayBuffer });
export const textIn = (deck: unknown): string | undefined => (deck as { pages: { elements: { text: string }[] }[] }).pages[0]?.elements[0]?.text;

export function world(files: string[] = []) {
	const folder = new CopyFolder();
	const there = new Set(files);
	const kept: [string, string][] = [];
	const free = (path: string) => !there.has(path);
	const store = new FolderCopyStore(folder, "rec", () => 7, { free, kept: (path, at) => kept.push([path, at]) });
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
		return store.move(from, to, free, () => false);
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
	return { folder, store, there, free, kept, open, rename, all };
}
