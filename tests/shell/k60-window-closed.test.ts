// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { docUi } from "../../src/shell/doc-ui";
import { createKit } from "../../src/shell/kit";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };
const notices = () => FakeNotice.made.map((n) => n.message);
const KEPT = "「a」還沒存檔就關掉了，改動已留一份。重新打開這份簡報就能還原。";

interface Shown {
	contentEl: HTMLElement;
	tab: { flushCopy(): Promise<void> | null; settled: Promise<void> };
}
const viewOf = (leaf: FakeLeaf) => leaf.view as unknown as Shown;

async function open(w: World, leaf = w.workspace.tab()) {
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState(DECK);
	await settle();
	return leaf;
}

async function edit(w: World, leaf: FakeLeaf) {
	w.workspace.setActiveLeaf(leaf);
	(viewOf(leaf).contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
	w.timers.run(LOOK_MS);
}

/** The pop-out window of `leaf` is closed: out of the workspace first, then detached (Obsidian 1.13.7). */
async function closeWindow(w: World, leaf: FakeLeaf) {
	const all = w.workspace.iterateAllLeaves.bind(w.workspace);
	w.workspace.iterateAllLeaves = (fn) => all((l) => (l === leaf ? undefined : fn(l)));
	leaf.detach();
	await settle(80);
	w.workspace.iterateAllLeaves = all;
}

/** The first tab on a deck, and a second one that got past the hook. */
async function twins() {
	const w = await makeWorld();
	const first = await open(w);
	const second = w.workspace.tab();
	w.workspace.setActiveLeaf(second);
	await w.unhooked.call(second, DECK);
	await settle();
	return { w, first, second };
}

describe("K60 closing a pop-out window with unsaved edits says what happened to them", () => {
	it("K60 names the deck, says a copy was kept and that opening it again restores it", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		await closeWindow(w, leaf);
		expect(notices()).toEqual([KEPT]);
		const again = await open(w);
		await until(() => FakeModal.made.length === 1);
		FakeModal.made[0]?.button("還原").click();
		await viewOf(again).tab.settled;
	});

	it("K60 says it only after the copy is written", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		const write = w.copies.write.bind(w.copies);
		let release = (): void => undefined;
		const gate = new Promise<void>((r) => (release = r));
		w.copies.write = (copy) => gate.then(() => write(copy));
		await closeWindow(w, leaf);
		expect(notices()).toEqual([]);
		release();
		await until(() => notices().length > 0);
		expect(notices()).toEqual([KEPT]);
		expect(w.copies.kept.has("a.deck")).toBe(true);
	});

	it("K60 says nothing when there is nothing unsaved", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await closeWindow(w, leaf);
		expect(notices()).toEqual([]);
	});

	it("K60 does not claim a copy when writing it failed", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		w.copies.write = () => Promise.reject(new Error("disk full"));
		await closeWindow(w, leaf);
		expect(notices()).toEqual(["「a」還沒存檔就關掉了，而且沒能留下副本（disk full），沒存檔的改動沒有保住。"]);
	});

	it("K60 says only an earlier copy is there when the last write failed", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		w.timers.run(COPY_MS);
		await until(() => w.copies.kept.size === 1);
		await edit(w, leaf);
		w.copies.write = () => Promise.reject(new Error("disk full"));
		await closeWindow(w, leaf);
		expect(notices()).toEqual(["「a」還沒存檔就關掉了，最後的改動沒能留下（disk full）。重新打開只能還原到較早留下的內容。"]);
	});

	it("K60 does not claim a copy for a second tab of a deck, whose copy belongs to the first", async () => {
		const { w, second } = await twins();
		await edit(w, second);
		await closeWindow(w, second);
		expect(notices()).toEqual(["「a」還沒存檔就關掉了，而且沒能留下副本（這份簡報也開在另一個分頁，工作副本歸那個分頁），沒存檔的改動沒有保住。"]);
	});

	it("K60 tells to close the other tab first when the deck is still open there", async () => {
		const { w, first } = await twins();
		await edit(w, first);
		await closeWindow(w, first);
		expect(notices()).toEqual(["「a」還沒存檔就關掉了，改動已留一份。這份簡報還開在別的分頁，把那個分頁也關掉再重新打開，就能還原。"]);
	});

	it.each(["存檔", "不存"])("K60 an ordinary tab closed with %s gets no second message", async (answer) => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		leaf.detach();
		await until(() => FakeModal.made.length === 1);
		FakeModal.made[0]?.button(answer).click();
		await settle(80);
		expect(w.workspace.leaves).not.toContain(leaf);
		expect(notices()).toEqual([]);
	});

	it("K60 says nothing when Obsidian quits or the view goes because the plugin unloads", async () => {
		const w = await makeWorld();
		const leaf = await open(w);
		await edit(w, leaf);
		await viewOf(leaf).tab.flushCopy();
		await leaf.view.onClose();
		await settle(80);
		expect(w.copies.kept.has("a.deck")).toBe(true);
		expect(notices()).toEqual([]);
	});

	it("K60 the message is made in the main window, not in the one that is closing", () => {
		const popout = new Window() as unknown as typeof window;
		const host = window as unknown as { activeWindow?: typeof window };
		host.activeWindow = popout;
		const shownIn: unknown[] = [];
		const said: string[] = [];
		class Notice {
			constructor(message: string) {
				shownIn.push(host.activeWindow);
				said.push(message);
			}
		}
		const kit = createKit({ Modal: FakeModal as never, Notice: Notice as never, app: {} as never, getLanguage: () => "en", vault: {} as never });
		docUi(kit, () => "x/Talk.deck", () => ({ doc: document })).windowClosed?.({ left: "all", twin: false, why: "" });
		expect(shownIn).toEqual([window]);
		expect(host.activeWindow).toBe(popout);
		expect(said).toEqual(["“Talk” was closed before saving. A copy of the changes was kept: open the deck again to restore them."]);
		delete host.activeWindow;
	});
});
