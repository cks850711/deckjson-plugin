// @vitest-environment happy-dom
// T11: disabling the plugin closes its open questions, and a closed restore question counts as "restore". The tab
// must not go on to draw the copy then: the slide's stylesheets have just been taken out of the document.
import { afterEach, describe, expect, it } from "vitest";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { releaseStyles } from "../../src/shell/release-styles";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	document.body.replaceChildren();
	document.adoptedStyleSheets = [];
});

const DECK = { type: VIEW_TYPE_DECK, state: { file: "a.deck" } };
const content = (leaf: FakeLeaf) => (leaf.view as unknown as { contentEl: HTMLElement }).contentEl;

async function open(w: World): Promise<FakeLeaf> {
	const leaf = w.workspace.tab();
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState(DECK);
	await settle();
	return leaf;
}

/** What main.ts does when the plugin is disabled, in its order: the dialogs are closed, the styles go last. */
function disable(w: World): void {
	w.kit.dispose();
	releaseStyles({ containerEl: document.body, iterateAllLeaves: () => undefined });
}

/** A world where a.deck has a working copy left by a pop-out window closed over an unsaved text. */
async function withCopy(): Promise<World> {
	const w = await makeWorld();
	const leaf = await open(w);
	(content(leaf).querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
	w.timers.run(LOOK_MS);
	w.timers.run(COPY_MS);
	await until(() => w.copies.kept.size === 1);
	/* A window that is closed leaves the workspace before its tab is detached: nothing is asked. */
	const all = w.workspace.iterateAllLeaves.bind(w.workspace);
	w.workspace.iterateAllLeaves = (fn) => all((l) => (l === leaf ? undefined : fn(l)));
	leaf.detach();
	await settle(80);
	w.workspace.iterateAllLeaves = all;
	resetFakes();
	return w;
}

const bytes = (b: ArrayBuffer): number[] => Array.from(new Uint8Array(b));

describe("T11 disabling the plugin while the restore question is open", () => {
	it("T11 leaves no stylesheet of the plugin, and the copy and the file as they were", async () => {
		const w = await withCopy();
		const copy = w.copies.kept.get("a.deck");
		const kept = bytes(copy?.bytes as ArrayBuffer);
		const file = bytes(w.files.get("a.deck")?.bytes as ArrayBuffer);
		const leaf = await open(w);
		await until(() => FakeModal.made.length === 1);
		expect(document.adoptedStyleSheets.length).toBe(2);

		disable(w);
		await settle(80);
		expect(document.adoptedStyleSheets).toEqual([]);
		/* Obsidian then closes the view. */
		await leaf.view.onClose();
		await settle(80);
		expect(document.adoptedStyleSheets).toEqual([]);
		expect(FakeModal.made).toHaveLength(1);
		expect(bytes(w.copies.kept.get("a.deck")?.bytes as ArrayBuffer)).toEqual(kept);
		expect(w.copies.kept.get("a.deck")?.baseHash).toBe(copy?.baseHash);
		expect(bytes(w.files.get("a.deck")?.bytes as ArrayBuffer)).toEqual(file);
	});

	it("T11 draws nothing either when the file is still being read", async () => {
		const w = await makeWorld();
		const read = w.app.vault.readBinary.bind(w.app.vault);
		let release = (): void => undefined;
		const gate = new Promise<void>((r) => (release = r));
		w.app.vault.readBinary = (f) => gate.then(() => read(f));
		const leaf = w.workspace.tab();
		w.workspace.setActiveLeaf(leaf);
		const opening = leaf.setViewState(DECK);
		await settle();
		disable(w);
		release();
		await opening;
		await settle(80);
		expect(document.adoptedStyleSheets).toEqual([]);
		expect(content(leaf).querySelector('[data-role="slide"]')).toBeNull();
	});
});
