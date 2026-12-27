import { expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig } from "./doc-rig";

// B.deck is open with unsaved edits and is deleted; the person answers "cancel", so the tab stays (leave-guard.ts).
// Then A.deck, closed, with unsaved edits kept, is renamed to B.deck.
const A = "Notes/a.deck";
const B = "Notes/b.deck";
const free = (p: string) => p !== B;
async function world() {
	const folder = new CopyFolder();
	const store = new FolderCopyStore(folder, "rec", () => 7);
	await store.write({ path: A, savedAt: 1, baseHash: "h", bytes: await bytesOf(deckWith("edits of A")) });
	const tab = await rig(deckWith("saved B"));
	tab.deps.copies = store;
	tab.deps.path = () => B; // the TFile of a deleted file keeps its path
	const type = async (text: string) => {
		edit(tab, text);
		tab.doc.changed();
		tab.timers.run(LOOK_MS);
		tab.timers.run(COPY_MS);
		await tab.doc.idle();
	};
	await type("edits of B");
	const texts = async () => {
		const all: string[] = [];
		for (const c of await listCopies(folder, "rec")) {
			const got = await store.read(c.path);
			all.push(JSON.stringify(got && (await deckFromBytes(got.bytes))));
		}
		return all.join();
	};
	const rename = (store as { move?: FolderCopyStore["move"] }).move ? () => store.move(A, B, free) : () => Promise.resolve();
	return { folder, store, tab, type, texts, rename };
}

it("F12 control: right after the rename both decks' edits are kept", async () => {
	const w = await world();
	await w.rename();
	expect(await w.texts()).toContain("edits of A");
	expect(await w.texts()).toContain("edits of B");
});
it("F12 the left-over tab goes on being edited: A's edits are still kept somewhere", async () => {
	const w = await world();
	await w.rename();
	await w.type("more edits of B");
	expect(await w.texts()).toContain("edits of A");
});
it("F12 the left-over tab is closed with 'do not save': A's edits are still kept", async () => {
	const w = await world();
	await w.rename();
	w.tab.ui.leaveAnswer = "discard";
	expect(await w.tab.doc.confirmLeave()).toBe(true);
	expect(await w.texts()).toContain("edits of A");
});
it("F12 the left-over tab only goes away (reload, disable): A's edits are still kept", async () => {
	const w = await world();
	await w.rename();
	await w.tab.doc.shutdown();
	expect(await w.texts()).toContain("edits of A");
});
