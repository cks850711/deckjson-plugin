// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };
const NOTE = { type: "markdown", state: { file: "note.md" } };

interface Shown {
	contentEl: HTMLElement;
	save(): Promise<void>;
	tab: { editor: { currentDeck(): { pages: { elements: unknown[] }[] } } | null; dirty: boolean; onDiskChanged(): Promise<void> };
}
const viewOf = (leaf: FakeLeaf) => leaf.view as unknown as Shown;
const count = (leaf: FakeLeaf) => viewOf(leaf).tab.editor?.currentDeck().pages[0]?.elements.length;
const keptCount = async (w: World) => ((await deckFromBytes(w.copies.kept.get("a.deck")!.bytes)) as { pages: { elements: unknown[] }[] }).pages[0]?.elements.length;

async function open(w: World, leaf = w.workspace.tab()) {
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState(DECK);
	await settle();
	return leaf;
}

async function add(w: World, leaf: FakeLeaf) {
	w.workspace.setActiveLeaf(leaf);
	(viewOf(leaf).contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
	w.timers.run(LOOK_MS);
	w.timers.run(COPY_MS);
	await settle(80);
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

const notices = () => FakeNotice.made.map((n) => n.message);

describe("F08 a second tab of one deck keeps no working copy, and says so", () => {
	it("F08 the person is told once, at the first change", async () => {
		const { w, second } = await twins();
		expect(notices()).toEqual([]);
		await add(w, second);
		await add(w, second);
		expect(notices()).toEqual(["無法寫入工作副本：這份簡報也開在另一個分頁，工作副本歸那個分頁\n存檔之前，關掉分頁或當機會丟掉未存的改動。"]);
		expect(w.copies.kept.has("a.deck")).toBe(false);
	});

	it("F08 closing it with a change still asks", async () => {
		const { w, second } = await twins();
		await add(w, second);
		second.detach();
		await until(() => FakeModal.made.length > 0);
		expect(FakeModal.made).toHaveLength(1);
		expect(w.workspace.leaves).toContain(second);
	});

	it("F08 it does not remove the first tab's copy when it reads the file again", async () => {
		const { w, first, second } = await twins();
		await add(w, first);
		(w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes = await bytesOf(deckWith("outside"));
		await viewOf(second).tab.onDiskChanged();
		await settle(80);
		await add(w, second);
		expect(await keptCount(w)).toBe(2);
		expect(FakeModal.made).toHaveLength(0);
	});

	it("F08 the first tab goes on keeping its copy after it reads the file again", async () => {
		const { w, first } = await twins();
		(w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes = await bytesOf(deckWith("outside"));
		await viewOf(first).tab.onDiskChanged();
		await settle(80);
		await add(w, first);
		expect(await keptCount(w)).toBe(count(first));
		expect(count(first)).toBe(2);
		expect(notices()).toEqual([]);
	});

	it("F08 a tab that shows another file afterwards keeps that file's copy", async () => {
		const { w, second } = await twins();
		await second.setViewState({ type: VIEW_TYPE_DECK, state: { file: "b.deck" } });
		await settle(80);
		await add(w, second);
		expect(w.copies.kept.has("b.deck")).toBe(true);
	});
});

/** A tab of a.deck that is not loaded yet, and a new tab asking for that deck; `go` lets the loading end. */
async function loading(reveal?: "fails") {
	const w = await makeWorld();
	const owner = w.workspace.tab();
	await owner.setViewState(DECK, "deferred");
	let go = () => {};
	const gate = new Promise<void>((r) => (go = r));
	const real = w.workspace.revealLeaf.bind(w.workspace);
	w.workspace.revealLeaf = async (leaf) => {
		await gate;
		if (reveal) throw new Error("cannot reveal");
		await real(leaf);
	};
	const fresh = w.workspace.tab();
	w.workspace.setActiveLeaf(fresh);
	const jumping = fresh.setViewState(DECK);
	await settle();
	return { w, owner, fresh, jumping, go: () => go() };
}

describe("F08 a tab asked for something else while the jump is on its way", () => {
	it("F08 keeps it when the newer request has not replaced the empty view yet", async () => {
		const { w, fresh, jumping, go } = await loading();
		let release = () => {};
		fresh.view.onClose = () => new Promise<void>((r) => (release = r));
		const note = fresh.setViewState(NOTE);
		expect(fresh.view.getViewType()).toBe("empty");
		go();
		await jumping;
		expect(w.workspace.leaves).toContain(fresh);
		release();
		await note;
		expect(fresh.view.getViewType()).toBe("markdown");
	});

	it("F08 keeps it when the jump then fails: the older request does not replace the newer content", async () => {
		const { w, fresh, jumping, go } = await loading("fails");
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		await fresh.setViewState(NOTE);
		go();
		await jumping;
		await settle();
		expect(w.workspace.leaves).toContain(fresh);
		expect(fresh.view.getViewType()).toBe("markdown");
	});

	it("F08 is still closed when nothing else was asked of it", async () => {
		const { w, owner, jumping, go } = await loading();
		go();
		await jumping;
		expect(w.workspace.leaves).toEqual([owner]);
	});

	it("F08 is not closed when it came to show something else without being asked through the hook", async () => {
		const { w, fresh, jumping, go } = await loading();
		fresh.view.getViewType = () => "graph";
		go();
		await jumping;
		expect(w.workspace.leaves).toContain(fresh);
	});

	it("F08 is not closed when it was pinned meanwhile", async () => {
		const { w, fresh, jumping, go } = await loading();
		fresh.pinned = true;
		go();
		await jumping;
		expect(w.workspace.leaves).toContain(fresh);
	});
});
