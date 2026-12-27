import { expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { remindLeftovers, type LeftoverAnswer } from "../../src/shell/leftovers";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { bytesOf, deckWith } from "./doc-rig";

// The start-up question about the copy of the deleted b.deck is open; meanwhile (in a pop-out window) c.deck, which has
// unsaved edits kept, is renamed to b.deck. The answer is about the old b.deck, not about c's edits.
for (const answer of ["later", "discard", "recover"] as LeftoverAnswer[]) it(`F12 answer ${answer}: c's edits are still kept`, async () => {
	const folder = new CopyFolder();
	const store = new FolderCopyStore(folder, "rec", () => 7);
	await store.write({ path: "b.deck", savedAt: 1, baseHash: "h", bytes: await bytesOf(deckWith("edits of B")) });
	await store.write({ path: "c.deck", savedAt: 2, baseHash: "h", bytes: await bytesOf(deckWith("edits of C")) });
	const files = new Set(["c.deck"]);
	await remindLeftovers({
		list: () => listCopies(folder, "rec"), read: (p) => store.read(p), clear: (p) => store.clear(p),
		exists: (p) => files.has(p), openPaths: () => [], now: () => 10, openDeck: () => Promise.resolve(),
		recover: () => Promise.resolve("b (1).deck"),
		ui: {
			ask: async () => {
				files.delete("c.deck");
				files.add("b.deck");
				if ("move" in store) await store.move("c.deck", "b.deck", (p) => !files.has(p));
				return answer;
			},
			unreadable: () => undefined, recovered: () => undefined,
		},
	});
	const all: string[] = [];
	for (const c of await listCopies(folder, "rec")) all.push(JSON.stringify(await deckFromBytes((await store.read(c.path))!.bytes)));
	expect(all.join()).toContain("edits of C");
});
