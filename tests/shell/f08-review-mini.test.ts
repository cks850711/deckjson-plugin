// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { COPY_MS, DeckDoc, LOOK_MS } from "../../src/shell/deck-doc";
import { deckFromBytes } from "../../src/core/io/container";
import { installFakeCanvas } from "../core/render-dom";
import { resetFakes } from "./dialog-fakes";
import { MemCopies, MemFile, ManualTimers, Say, bytesOf, deckWith, settle, until, type Rec } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";
installFakeCanvas();
afterEach(() => { resetFakes(); vi.restoreAllMocks(); });

const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };
const NOTE = { type: "markdown", state: { file: "note.md" } };
interface Paged { pages: { elements: unknown[] }[] }
interface Shown {
	tab: { editor: { currentDeck(): Paged } | null; dirty: boolean } | null | undefined;
	contentEl: HTMLElement;
	save(): Promise<void>;
}
const viewOf = (l: FakeLeaf) => l.view as unknown as Shown;
const tabOf = (l: FakeLeaf) => viewOf(l).tab;
const n = (l: FakeLeaf) => tabOf(l)?.editor?.currentDeck().pages[0]?.elements.length;
const kept = async (bytes: ArrayBuffer) => ((await deckFromBytes(bytes)) as Paged).pages[0]?.elements.length;
async function open(w: World, state: typeof DECK | typeof NOTE = DECK, leaf = w.workspace.tab(), later?: "deferred") {
	w.workspace.setActiveLeaf(leaf); await leaf.setViewState(state, later); await settle(); return leaf;
}
async function edit(w: World, leaf: FakeLeaf) {
	w.workspace.setActiveLeaf(leaf);
	(viewOf(leaf).contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle(); w.timers.run(LOOK_MS); w.timers.run(COPY_MS); await settle(80);
}

/* One 10 MiB picture used on `pages` pages: about 10 MiB as a file, pages x 13.98 M characters as JSON. */
const PIC = `data:image/png;base64,${"A".repeat(13_981_012)}`;
const big = (pages: number, text = "a"): Rec => ({
	...deckWith(text),
	pages: Array.from({ length: pages }, (_, i) => ({ id: `p${String(i)}`, bgImage: PIC, elements: [{ id: `t${String(i)}`, type: "text", x: 0, y: 0, w: 100, h: 50, text: i ? "" : text }] })),
});
async function bigRig(opened: Rec) {
	const editor = { deck: opened, currentDeck(): Rec { return this.deck; } };
	const file = new MemFile(await bytesOf(opened)); const copies = new MemCopies(); const ui = new Say(); const timers = new ManualTimers(); const marks: boolean[] = [];
	const doc = new DeckDoc({ editor: () => editor as never, file, copies, path: () => "Notes/talk.deck", timers, ui, marker: (d) => marks.push(d), now: () => 1 });
	doc.begin(file.bytes);
	return { editor, file, copies, ui, timers, marks, doc };
}

describe("RV4 (a) whole deck does not fit in one string", () => {
	const change = async (r: Awaited<ReturnType<typeof bigRig>>, deck: Rec) => {
		r.editor.deck = deck;
		r.doc.changed(); r.timers.run(LOOK_MS); r.timers.run(COPY_MS); await r.doc.idle();
	};
	it("F05 a1 pages duplicated past the limit: Mod+S saves", { timeout: 120_000 }, async () => {
		const r = await bigRig(big(30)); await change(r, big(40, "typed"));
		const saved = await r.doc.save().then((x) => x, (e: unknown) => `threw ${String(e)}`);
		console.log("A1", JSON.stringify({ mb: +(r.file.bytes.byteLength / 1048576).toFixed(1), saved, told: r.ui.failures.length, writes: r.file.writes.length, copy: r.copies.writes }));
		expect(saved).toBe("saved");
	});
	it("F06 a2 the same, tab closed without saving: asked, or a copy kept", { timeout: 120_000 }, async () => {
		const r = await bigRig(big(30)); await change(r, big(40, "typed"));
		const leave = await r.doc.confirmLeave(); await r.doc.shutdown();
		console.log("A2", JSON.stringify({ marks: r.marks, asked: r.ui.leaveAsked, leave, copy: r.copies.writes }));
		expect(r.ui.leaveAsked + r.copies.writes).toBeGreaterThan(0);
	});
	it("F05 a3 a 10 MiB file already past it opens under F04; an edit is saved", { timeout: 120_000 }, async () => {
		const file = await bytesOf(big(40));
		const r = await bigRig(await deckFromBytes(file) as Rec); await change(r, big(40, "typed"));
		const saved = await r.doc.save(); const leave = await r.doc.confirmLeave();
		console.log("A3", JSON.stringify({ mb: +(file.byteLength / 1048576).toFixed(1), marks: r.marks, saved, told: r.ui.failures.length, asked: r.ui.leaveAsked, leave, copy: r.copies.writes }));
		expect(saved).toBe("saved");
	});
	it("T03 a4 the file changes outside: the edits are not dropped without a question", { timeout: 120_000 }, async () => {
		const r = await bigRig(big(30)); await change(r, big(40, "typed"));
		r.file.bytes = await bytesOf(deckWith("outside"));
		const what = await r.doc.externalChange();
		console.log("A4", JSON.stringify({ what, asked: r.ui.externalAsked }));
		expect(r.ui.externalAsked).toBe(1);
	});
	it("F05 a5 the real view and editor: open the 10 MiB file, add a text, save, close the tab", { timeout: 300_000 }, async () => {
		const w = await makeWorld();
		(w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes = await bytesOf(big(40));
		const before = w.files.get("a.deck")!.bytes;
		const leaf = await open(w); await until(() => !!tabOf(leaf)?.editor);
		const n0 = n(leaf); await edit(w, leaf);
		const n1 = n(leaf);
		await viewOf(leaf).save().catch(() => undefined); await settle(500);
		const written = w.files.get("a.deck")!.bytes !== before;
		leaf.detach(); await settle(500);
		console.log("A5", JSON.stringify({ n0, n1, written, copy: w.copies.kept.has("a.deck"), tabStillThere: w.workspace.leaves.includes(leaf), dialogs: document.querySelectorAll(".modal").length }));
		expect(written || w.copies.kept.has("a.deck") || w.workspace.leaves.includes(leaf)).toBe(true);
	});
});

describe("RV4 (b) second tab got past the hook", () => {
	it("F08 b1 editing the second overwrites the first's copy", async () => {
		const w = await makeWorld();
		const first = await open(w); await edit(w, first); await edit(w, first);
		const second = w.workspace.tab(); w.workspace.setActiveLeaf(second);
		await w.unhooked.call(second, DECK); await settle();
		const before = await kept(w.copies.kept.get("a.deck")!.bytes);
		await edit(w, second);
		const after = await kept(w.copies.kept.get("a.deck")!.bytes);
		console.log("B1", { first: n(first), second: n(second), before, after });
		expect(after).toBe(before);
	});
	it("F08 b2 saving the second with nothing kept: first's copy", async () => {
		const w = await makeWorld();
		const first = await open(w); await edit(w, first);
		const second = w.workspace.tab(); w.workspace.setActiveLeaf(second);
		await w.unhooked.call(second, DECK); await settle();
		await edit(w, second); await viewOf(second).save(); await settle(80);
		console.log("B2", { copy: w.copies.kept.has("a.deck"), firstInMemory: n(first), firstDirty: tabOf(first)?.dirty });
		expect(w.copies.kept.has("a.deck")).toBe(true);
	});
});

describe("RV4 jump closes what the tab shows by then", () => {
	it("F08 c1 a note opened in the empty tab while the deck's own tab is still loading stays", async () => {
		const w = await makeWorld();
		const owner = await open(w, DECK, w.workspace.tab(), "deferred");
		const orig = w.app.vault.readBinary; let go = () => {};
		w.app.vault.readBinary = (f) => new Promise<void>((r) => (go = r)).then(() => orig(f));
		const fresh = w.workspace.tab(); w.workspace.setActiveLeaf(fresh);
		const jumping = fresh.setViewState(DECK); await settle();
		w.workspace.setActiveLeaf(fresh); await fresh.setViewState(NOTE);
		expect(fresh.view.getViewType()).toBe("markdown");
		go(); await jumping; await settle();
		console.log("C1", { leaves: w.workspace.leaves.length, noteThere: w.workspace.leaves.includes(fresh), owner: n(owner) });
		expect(w.workspace.leaves).toContain(fresh);
	});
	it("F08 c2 another deck with unsaved edits in that tab: asked, not lost", async () => {
		const w = await makeWorld();
		await open(w, DECK, w.workspace.tab(), "deferred");
		const orig = w.app.vault.readBinary; let go = () => {};
		w.app.vault.readBinary = (f) => (f.path === "a.deck" ? new Promise<void>((r) => (go = r)).then(() => orig(f)) : orig(f));
		const fresh = w.workspace.tab(); w.workspace.setActiveLeaf(fresh);
		const jumping = fresh.setViewState(DECK); await settle();
		await fresh.setViewState({ type: VIEW_TYPE_DECK, state: { file: "b.deck" } }); await settle(); await edit(w, fresh);
		go(); await jumping; await settle();
		console.log("C2", { there: w.workspace.leaves.includes(fresh), el: n(fresh) });
		expect(w.workspace.leaves).toContain(fresh);
	});
	it("F08 d1 two at once in two new tabs: one editor", async () => {
		const w = await makeWorld();
		const a = w.workspace.tab(), b = w.workspace.tab(), c = w.workspace.tab();
		await Promise.all([a.setViewState(DECK), b.setViewState(DECK), c.setViewState(DECK)]); await settle();
		console.log("D1", w.workspace.leaves.length, w.workspace.leaves.filter((l) => tabOf(l)?.editor).length);
		expect(w.workspace.leaves).toEqual([a]);
	});
	it("F08 d2 reveal rejects midway with a note in the asking tab: note goes only because the person asked, first keeps edits", async () => {
		const w = await makeWorld();
		const first = await open(w); await edit(w, first);
		const kept = w.copies.kept.get("a.deck");
		w.workspace.revealThrows = true;
		const second = await open(w, DECK);
		await settle(80);
		console.log("D2", { leaves: w.workspace.leaves.length, same: w.copies.kept.get("a.deck") === kept, first: n(first), second: n(second) });
		expect(w.copies.kept.get("a.deck")).toBe(kept);
	});
});
