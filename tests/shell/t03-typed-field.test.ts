// @vitest-environment happy-dom
/* T03: the file changes outside while something is typed in a field that was not left, and nothing else is unsaved. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, settle } from "./doc-rig";
import { makeWorld } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

interface TabView {
	contentEl: HTMLElement;
	tab: { onDiskChanged(): Promise<void>; editor: { currentDeck(): { pages: { notes?: string }[] } } };
}

/** Types notes in a.deck, changes the file outside, and tells what the person sees. */
async function typing(how: "typed" | "left" | "composing" | "same file") {
	const w = await makeWorld();
	const leaf = w.workspace.tab();
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState({ type: VIEW_TYPE_DECK, state: { file: "a.deck" } });
	await settle();
	const view = leaf.view as unknown as TabView;
	const box = () => view.contentEl.querySelector<HTMLTextAreaElement>('[data-role="page-notes"]') as HTMLTextAreaElement;
	const n = box();
	n.focus();
	if (how === "composing") n.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
	n.value = "My speech";
	n.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
	if (how === "left") {
		n.dispatchEvent(new Event("change", { bubbles: true }));
		n.blur();
		await settle();
	}
	if (how !== "same file") (w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes = await bytesOf(deckWith("changed outside"));
	void view.tab.onDiskChanged();
	await settle();
	const copy = w.copies.kept.get("a.deck");
	return {
		asked: FakeModal.made.length,
		box: box().value,
		deck: view.tab.editor.currentDeck().pages[0]?.notes ?? "",
		copy: copy ? ((await deckFromBytes(copy.bytes)) as { pages: { notes?: string }[] }).pages[0]?.notes : undefined,
	};
}

describe("T03 a change outside while a field is typed in", () => {
	it("T03 notes typed and not left: a change outside asks before loading over them", async () => {
		const r = await typing("typed");
		expect(r).toMatchObject({ asked: 1, box: "My speech" });
		expect(r.deck).toBe("My speech");
	});

	it("T03 the same after leaving the field", async () => {
		const r = await typing("left");
		expect(r).toMatchObject({ asked: 1, box: "My speech" });
	});

	it("T03 characters an input method is composing are asked about too", async () => {
		/* Only that it asks: this DOM does not end the composition when the question takes the focus. */
		expect((await typing("composing")).asked).toBe(1);
	});

	it("T03 a notice about the file as it is leaves what is typed alone", async () => {
		const r = await typing("same file");
		expect(r).toMatchObject({ asked: 0, box: "My speech", deck: "" });
	});
});
