import { expect, it } from "vitest";
import { hashText } from "../../src/shell/hash";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { bytesOf, deckWith } from "./doc-rig";

const slot = (p: string) => `rec/copy-${hashText(p)}`;
async function two() {
	const folder = new CopyFolder();
	const store = new FolderCopyStore(folder, "rec", () => 7);
	return { folder, store, one: await bytesOf(deckWith("one")), other: await bytesOf(deckWith("two")) };
}
it("F12 S1 disk full while the readable copy at the new path is moved away: it is still listed, so it is asked about", async () => {
	const { folder, store, one, other } = await two();
	await store.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: one });
	await store.write({ path: "b.deck", savedAt: 2, baseHash: "h", bytes: other });
	folder.writeBinary = () => Promise.reject(new Error("ENOSPC"));
	await store.move("a.deck", "b.deck", () => true).catch(() => undefined);
	console.log([...folder.files.keys()].map((k) => k.replace(/[0-9a-f]{14}/, "#")).join(" "));
	expect((await listCopies(folder, "rec")).length).toBe(2);
});
it("F12 S2 newest copy damaged, earlier one whole, deck renamed: the earlier one is found under the new name", async () => {
	const { folder, store, one, other } = await two();
	await store.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: one });
	folder.stopAt(2, "before");
	await store.write({ path: "a.deck", savedAt: 2, baseHash: "h", bytes: other }).catch(() => undefined);
	folder.restart();
	folder.files.set(`${slot("a.deck")}-2.deck`, new Uint8Array([1]).buffer);
	const again = new FolderCopyStore(folder, "rec", () => 7);
	await again.move("a.deck", "b.deck", () => true).catch(() => undefined);
	expect((await again.read("b.deck"))?.savedAt).toBe(1);
});
it("F12 S3 renamed by another program and back in Obsidian: the deck finds its own copy again", async () => {
	const { store, one } = await two();
	await store.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: one });
	await store.move("b.deck", "a.deck", () => true); // Finder: a -> b (no event); Obsidian: b -> a
	expect(await store.read("a.deck")).not.toBeNull();
});
