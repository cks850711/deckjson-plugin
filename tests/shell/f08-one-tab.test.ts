// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { interceptOpens } from "../../src/shell/one-tab";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();

// F08: a deck that already has a tab is not opened a second time; the request goes to that tab. The workspace
// here is a stand-in (f08-world.ts); which of Obsidian's ways of opening end where is checked in Obsidian.

afterEach(() => resetFakes());

const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };
const OTHER = { type: VIEW_TYPE_DECK, state: { file: "b.deck" } };
const NOTE = { type: "markdown", state: { file: "note.md" } };

interface Shown {
	tab: { editor: { currentDeck(): { pages: { elements: unknown[] }[] } } | null; dirty: boolean; settled: Promise<void> } | null;
}
const tabOf = (leaf: FakeLeaf) => (leaf.view as unknown as Shown).tab;
const editors = (w: World) => w.workspace.leaves.filter((l) => tabOf(l)?.editor).length;
const count = (leaf: FakeLeaf) => tabOf(leaf)?.editor?.currentDeck().pages[0]?.elements.length;

async function open(w: World, state: typeof DECK | typeof NOTE = DECK, leaf = w.workspace.tab(), later?: "deferred") {
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState(state, later);
	await settle();
	return leaf;
}

/** An unsaved change in the tab, kept in the working copy. */
async function edit(w: World, leaf: FakeLeaf) {
	w.workspace.setActiveLeaf(leaf);
	const root = (leaf.view as unknown as { contentEl: HTMLElement }).contentEl;
	(root.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
	w.timers.run(LOOK_MS);
	w.timers.run(COPY_MS);
	await until(() => w.copies.kept.size > 0);
}

describe("F08 opening a deck that already has a tab", () => {
	it("F08 in a new tab (Mod+click, a split, a new window): the new tab goes away and the first one is shown", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const second = await open(w);
		expect(w.workspace.leaves).toEqual([first]);
		expect(w.workspace.activeLeaf).toBe(first);
		expect(w.workspace.revealed).toContain(first);
		expect(second.getViewState().type).toBe("empty");
		expect(w.reads).toEqual(["a.deck"]);
	});

	it("F08 in a tab that shows a note: the note stays in its tab", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const note = await open(w, NOTE);
		await open(w, DECK, note);
		expect(w.workspace.leaves).toEqual([first, note]);
		expect(note.getViewState()).toEqual(NOTE);
		expect(w.workspace.activeLeaf).toBe(first);
		expect(editors(w)).toBe(1);
	});

	it("F08 in a tab that shows another deck with unsaved changes: nothing is asked and that tab keeps them", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const other = await open(w, OTHER);
		await edit(w, other);
		await open(w, DECK, other);
		expect(FakeModal.made).toHaveLength(0);
		expect(other.getViewState()).toEqual(OTHER);
		expect(count(other)).toBe(2);
		expect(w.workspace.activeLeaf).toBe(first);
	});

	it("F08 the first tab's unsaved changes and working copy are left alone, and nothing asks to restore", async () => {
		const w = await makeWorld();
		const first = await open(w);
		await edit(w, first);
		const kept = w.copies.kept.get("a.deck");
		const reads = w.copies.reads;
		await open(w);
		expect(FakeModal.made).toHaveLength(0);
		expect(w.copies.reads).toBe(reads);
		expect(w.copies.kept.get("a.deck")).toBe(kept);
		expect(count(first)).toBe(2);
		expect(tabOf(first)?.dirty).toBe(true);
	});

	it("F08 a tab that has not loaded yet counts as open, and is loaded when it is shown", async () => {
		const w = await makeWorld();
		const first = await open(w, DECK, w.workspace.tab(), "deferred");
		expect(w.reads).toEqual([]);
		await open(w);
		expect(w.workspace.leaves).toEqual([first]);
		expect(first.isDeferred).toBe(false);
		expect(editors(w)).toBe(1);
	});

	it("F08 the same tab set to the same file again, and another deck, open as usual", async () => {
		const w = await makeWorld();
		const first = await open(w);
		await open(w, DECK, first);
		const other = await open(w, OTHER);
		expect(w.workspace.leaves).toEqual([first, other]);
		expect(editors(w)).toBe(2);
		expect(w.workspace.revealed).toEqual([]);
	});

	it("F08 after the tab is closed the deck opens in a new one", async () => {
		const w = await makeWorld();
		(await open(w)).detach();
		const again = await open(w);
		expect(w.workspace.leaves).toEqual([again]);
		expect(editors(w)).toBe(1);
	});

	it("F08 a pinned empty tab is not closed", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const pinned = w.workspace.tab();
		pinned.pinned = true;
		await open(w, DECK, pinned);
		expect(w.workspace.leaves).toEqual([first, pinned]);
		expect(w.workspace.activeLeaf).toBe(first);
	});

	it("F08 when the jump fails the deck is opened as asked, and the first tab keeps its changes", async () => {
		const w = await makeWorld();
		const first = await open(w);
		await edit(w, first);
		w.workspace.revealThrows = true;
		const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const second = await open(w);
		errors.mockRestore();
		expect(w.workspace.leaves).toEqual([first, second]);
		expect(editors(w)).toBe(2);
		expect(count(first)).toBe(2);
		/* The copy is the first tab's: the second does not ask about it, so it cannot throw it away. */
		expect(FakeModal.made).toHaveLength(0);
		expect(w.copies.kept.has("a.deck")).toBe(true);
	});

	it("F08 a leaf that gets past the hook once the layout is up keeps its tab and opens as asked", async () => {
		const w = await makeWorld();
		const first = await open(w);
		await edit(w, first);
		const note = await open(w, NOTE);
		/* Something set the leaf's own method to the unwrapped one, as another plugin might. */
		Reflect.set(note, "setViewState", w.unhooked.bind(note));
		await open(w, DECK, note);
		await settle();
		expect(w.workspace.leaves).toEqual([first, note]);
		expect(editors(w)).toBe(2);
		expect(FakeModal.made).toHaveLength(0);
		expect(w.copies.kept.has("a.deck")).toBe(true);
	});

	it("F08 a tab that could not read the file tries again when it is jumped to", async () => {
		const w = await makeWorld();
		const file = w.files.get("a.deck") as { bytes: ArrayBuffer };
		file.bytes = new Uint8Array([1, 2, 3]).buffer;
		const first = await open(w);
		expect(editors(w)).toBe(0);
		file.bytes = await bytesOf(deckWith("mended"));
		await open(w);
		await until(() => editors(w) === 1);
		expect(w.workspace.leaves).toEqual([first]);
		expect(editors(w)).toBe(1);
	});
});

describe("F08 a saved layout that already holds two tabs of one deck", () => {
	const withCopy = async (w: World) => {
		w.copies.kept.set("a.deck", { path: "a.deck", savedAt: 1_700_000_000_000, baseHash: "old", bytes: await bytesOf(deckWith("kept", "edits")) });
	};

	it("F08 both on screen: one reads the file and asks once, the other is closed, the copy stays", async () => {
		const w = await makeWorld();
		await withCopy(w);
		w.workspace.layoutReady = false;
		const one = await open(w);
		const two = await open(w);
		expect(w.workspace.leaves).toEqual([one, two]);
		expect(w.reads).toEqual(["a.deck"]);
		expect(FakeModal.made).toHaveLength(1);
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		await settle();
		expect(w.workspace.leaves).toEqual([one]);
		expect(w.copies.kept.has("a.deck")).toBe(true);
		expect(FakeModal.made).toHaveLength(1);
		(FakeModal.made[0] as FakeModal).button("還原").click();
		await until(() => count(one) === 2);
		expect(count(one)).toBe(2);
		expect(w.copies.kept.has("a.deck")).toBe(true);
	});

	it("F08 one on screen and one not loaded: the one not loaded is closed", async () => {
		const w = await makeWorld();
		w.workspace.layoutReady = false;
		await open(w, DECK, w.workspace.tab(), "deferred");
		const shown = await open(w);
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		await settle();
		expect(w.workspace.leaves).toEqual([shown]);
	});

	it("F08 neither loaded: one is left", async () => {
		const w = await makeWorld();
		w.workspace.layoutReady = false;
		await open(w, DECK, w.workspace.tab(), "deferred");
		await open(w, DECK, w.workspace.tab(), "deferred");
		await open(w, OTHER, w.workspace.tab(), "deferred");
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		expect(w.workspace.leaves.map((l) => l.getViewState().state?.file)).toEqual(["a.deck", "b.deck"]);
		expect(w.reads).toEqual([]);
	});

	it("F08 the duplicate was the active tab: the one that is left becomes active", async () => {
		const w = await makeWorld();
		w.workspace.layoutReady = false;
		const one = await open(w);
		const two = await open(w);
		w.workspace.setActiveLeaf(two);
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		await settle();
		expect(w.workspace.activeLeaf).toBe(one);
	});

	it("F08 a duplicate given another deck before the sweep is a tab of its own and stays", async () => {
		const w = await makeWorld();
		w.workspace.layoutReady = false;
		const one = await open(w);
		const two = await open(w);
		await open(w, OTHER, two);
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		await settle();
		expect(w.workspace.leaves).toEqual([one, two]);
		expect(editors(w)).toBe(2);
		/* Read once each: the sweep must not read into an editor that is already there. */
		expect(w.reads).toEqual(["a.deck", "b.deck"]);
	});

	it("F08 the one that had the file is closed before the sweep: the other reads it instead of staying empty", async () => {
		const w = await makeWorld();
		w.workspace.layoutReady = false;
		const one = await open(w);
		const two = await open(w);
		one.detach();
		w.workspace.layoutReady = true;
		w.tabs.sweep();
		await until(() => editors(w) === 1);
		expect(w.workspace.leaves).toEqual([two]);
		expect(editors(w)).toBe(1);
	});
});

describe("F08 the hook on the leaf class", () => {
	it("F08 unloading puts the method back", async () => {
		const w = await makeWorld();
		const hooked = Reflect.get(w.Leaf.prototype, "setViewState") as unknown;
		const jump = vi.spyOn(w.tabs, "jump");
		w.restore();
		expect(Reflect.get(w.Leaf.prototype, "setViewState")).not.toBe(hooked);
		await open(w);
		await open(w);
		expect(jump).not.toHaveBeenCalled();
	});

	it("F08 when someone wrapped it since, it is left there and does nothing", async () => {
		const w = await makeWorld();
		const ours = Reflect.get(w.Leaf.prototype, "setViewState") as (this: unknown, ...a: unknown[]) => Promise<void>;
		const theirs = function (this: unknown, ...a: unknown[]): Promise<void> {
			return ours.apply(this, a);
		};
		Reflect.set(w.Leaf.prototype, "setViewState", theirs);
		const jump = vi.spyOn(w.tabs, "jump");
		w.restore();
		expect(Reflect.get(w.Leaf.prototype, "setViewState")).toBe(theirs);
		const first = await open(w);
		expect(first.getViewState()).toEqual(DECK);
		expect(jump).not.toHaveBeenCalled();
	});

	it("F08 a tab that showed a deck before the plugin was reloaded still goes through the new hook", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const other = await open(w, OTHER);
		await open(w, NOTE, other);
		w.restore();
		interceptOpens(w.Leaf.prototype, w.tabs);
		await open(w, DECK, other);
		expect(other.getViewState()).toEqual(NOTE);
		expect(w.workspace.activeLeaf).toBe(first);
	});
});
