// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { LOOK_MS } from "../../src/shell/deck-doc";
import { Dialogs } from "../../src/shell/dialogs";
import { hashBytes } from "../../src/shell/hash";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, flush, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();

/* Closing a whole pop-out window. Obsidian 1.13.7 first takes the window out of the workspace, then detaches its
 * tabs, then closes the window whatever those calls did (WorkspaceWindow.close). A question asked at that point
 * stayed in the closed window with its key scope still on the main window: Mod+S, Mod+W and Mod+P did nothing until
 * Escape was pressed a few times, and no later question showed up. */

afterEach(() => resetFakes());

const make = () => new Dialogs({ Modal: FakeModal as never, app: {} as never, lang: () => "zh-TW" });
const SPEC = { title: "t", body: ["q"], choices: [{ key: "ok" as const, label: "OK" }], dismiss: "no" as const };

describe("T03 a question whose window is closed", () => {
	it("T03 ends with the dismiss answer when its window goes away, and the next question is shown", async () => {
		const dialogs = make();
		const win = new Window();
		const doc = win.document as unknown as Document;
		let first: string | null = null;
		void dialogs.ask<"ok" | "no">({ doc }, SPEC).then((a) => (first = a.key));
		await flush();
		expect(FakeModal.made).toHaveLength(1);
		win.dispatchEvent(new win.Event("pagehide"));
		await flush();
		expect(first).toBe("no");
		expect(FakeModal.made[0]?.closes).toBeGreaterThan(0);
		void dialogs.ask<"ok" | "no">({ doc: document }, SPEC);
		await flush();
		expect(FakeModal.made).toHaveLength(2);
		expect(document.querySelector(".modal-container")).not.toBeNull();
	});

	it("T03 is not shown at all when the window is closed already", async () => {
		const dialogs = make();
		const win = new Window();
		const doc = win.document as unknown as Document;
		Object.defineProperty(win, "closed", { value: true });
		Object.defineProperty(doc, "defaultView", { value: win });
		let answer: string | null = null;
		void dialogs.ask<"ok" | "no">({ doc }, SPEC).then((a) => (answer = a.key));
		await flush();
		expect(answer).toBe("no");
		expect(FakeModal.made).toHaveLength(0);
	});
});

interface Shown {
	tab: { editor: { currentDeck(): { pages: { elements: unknown[] }[] } } | null; dirty: boolean; settled: Promise<void>; save(): Promise<string>; onDiskChanged(): Promise<void> } | null;
}
const tabOf = (leaf: FakeLeaf) => (leaf.view as unknown as Shown).tab;
const count = (leaf: FakeLeaf) => tabOf(leaf)?.editor?.currentDeck().pages[0]?.elements.length;
const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };

async function open(w: World, leaf = w.workspace.tab()) {
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState(DECK);
	await settle();
	return leaf;
}

async function edit(w: World, leaf: FakeLeaf) {
	const root = (leaf.view as unknown as { contentEl: HTMLElement }).contentEl;
	(root.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
	w.timers.run(LOOK_MS);
}

/** What closing the leaf's pop-out window does to it: out of the workspace first, then detached. The view is told a
 *  turn later here, so that nothing relies on it hearing of the closing before an ended question is answered. */
async function closeWindow(w: World, leaf: FakeLeaf) {
	const all = w.workspace.iterateAllLeaves.bind(w.workspace);
	w.workspace.iterateAllLeaves = (fn) => all((l) => (l === leaf ? undefined : fn(l)));
	const view = leaf.view;
	const onClose = view.onClose.bind(view);
	view.onClose = () => flush().then(onClose);
	leaf.detach();
	await settle();
}

const outside = async (w: World) => {
	const file = w.files.get("a.deck") as { bytes: ArrayBuffer };
	file.bytes = await bytesOf(deckWith("outside"));
	return file;
};
const asked = () => FakeModal.made[FakeModal.made.length - 1] as FakeModal;
const gone = (w: World, leaf: FakeLeaf) => !w.workspace.leaves.includes(leaf);

describe("F06 closing a pop-out window with unsaved edits", () => {
	it("F06 asks nothing, lets the tab go, keeps the edits, and offers them at the next open", async () => {
		const w = await makeWorld();
		const first = await open(w);
		const before = count(first) as number;
		await edit(w, first);
		await closeWindow(w, first);
		expect(FakeModal.made).toHaveLength(0);
		expect(gone(w, first)).toBe(true);
		await until(() => w.copies.kept.has("a.deck"));
		expect(w.copies.kept.has("a.deck")).toBe(true);
		const second = w.workspace.tab();
		w.workspace.setActiveLeaf(second);
		await second.setViewState(DECK);
		await until(() => FakeModal.made.length === 1);
		asked().button("還原").click();
		await tabOf(second)?.settled;
		expect(count(second)).toBe(before + 1);
	});

	it("F06 the copy's timer does not have to have run", async () => {
		const w = await makeWorld();
		const first = await open(w);
		await edit(w, first);
		expect(w.copies.kept.size).toBe(0);
		await closeWindow(w, first);
		await until(() => w.copies.kept.size === 1);
	});

	it("T03 an open question about a change outside ends without counting the file as seen", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		const seen = hashBytes((w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes);
		await edit(w, leaf);
		await outside(w);
		void tabOf(leaf)?.onDiskChanged();
		await until(() => FakeModal.made.length === 1);
		await closeWindow(w, leaf);
		expect(asked().closes).toBeGreaterThan(0);
		await until(() => w.copies.kept.size === 1);
		expect(w.copies.kept.get("a.deck")?.baseHash).toBe(seen);
	});

	it("T03 an open question before overwriting ends, nothing is written and the edits are kept", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		const file = await outside(w);
		const bytes = file.bytes;
		void tabOf(leaf)?.save();
		await until(() => FakeModal.made.length === 1);
		await closeWindow(w, leaf);
		expect(asked().closes).toBeGreaterThan(0);
		await until(() => w.copies.kept.size === 1);
		expect(file.bytes).toBe(bytes);
		expect(gone(w, leaf)).toBe(true);
	});

	it("T03 an open question before closing ends and the tab goes with the window", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		leaf.detach();
		await until(() => FakeModal.made.length === 1);
		expect(gone(w, leaf)).toBe(false);
		await closeWindow(w, leaf);
		expect(asked().closes).toBeGreaterThan(0);
		expect(FakeModal.made).toHaveLength(1);
		expect(gone(w, leaf)).toBe(true);
		await until(() => w.copies.kept.size === 1);
	});
});
