// @vitest-environment happy-dom
/* Every way of saving and of going away takes what is typed in a field that has not been left. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { settle } from "./doc-rig";
import { makeWorld } from "./f08-world";

installFakeCanvas();
afterEach(() => { resetFakes(); vi.restoreAllMocks(); });

async function open() {
	const w = await makeWorld();
	const leaf = w.workspace.tab();
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState({ type: VIEW_TYPE_DECK, state: { file: "a.deck" } });
	await settle();
	const view = leaf.view as unknown as { contentEl: HTMLElement; save(): Promise<void> };
	const notes = view.contentEl.querySelector<HTMLTextAreaElement>('[data-role="page-notes"]') as HTMLTextAreaElement;
	notes.focus();
	notes.value = "Region A";
	notes.dispatchEvent(new InputEvent("input", { bubbles: true }));
	const read = async (b: ArrayBuffer | undefined) => (b ? ((await deckFromBytes(b)) as { pages: { notes?: string }[] }).pages[0]?.notes : undefined);
	const file = () => read((w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes);
	const copy = () => read(w.copies.kept.get("a.deck")?.bytes);
	return { w, leaf, view, notes, file, copy };
}

describe("K47 a field typed into and not left", () => {
	it("K47 Mod+S and the Save command write it and leave the focus there", async () => {
		const o = await open();
		await o.view.save();
		await settle();
		expect(await o.file()).toBe("Region A");
		expect(document.activeElement).toBe(o.notes);
	});

	it("K47 closing the tab asks about it", async () => {
		const o = await open();
		o.leaf.detach();
		await settle();
		expect(FakeModal.made).toHaveLength(1);
		expect(o.w.workspace.leaves).toContain(o.leaf);
	});

	it("F06 a window closed with the tab keeps it in the working copy", async () => {
		const o = await open();
		/* The window leaves the workspace first; then its tabs are detached, with nobody to ask. */
		o.w.workspace.iterateAllLeaves = () => undefined;
		o.leaf.detach();
		await settle();
		expect(FakeModal.made).toHaveLength(0);
		expect(await o.copy()).toBe("Region A");
		expect(await o.file()).toBeUndefined();
	});
});
