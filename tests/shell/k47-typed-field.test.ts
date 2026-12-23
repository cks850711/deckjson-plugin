// @vitest-environment happy-dom
/* A value typed into a panel field and not left yet (the browser sends `change` only on leaving the field). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { settle, until } from "./doc-rig";
import { makeWorld } from "./f08-world";

installFakeCanvas();
afterEach(() => { resetFakes(); vi.restoreAllMocks(); });

async function open() {
	const w = await makeWorld();
	const quits: ((t: { addPromise(p: Promise<unknown>): void }) => void)[] = [];
	Object.assign(w.workspace, { on: (n: string, fn: never) => (n === "quit" && quits.push(fn), {}) });
	const leaf = w.workspace.tab();
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState({ type: VIEW_TYPE_DECK, state: { file: "a.deck" } });
	await settle();
	const root = (leaf.view as unknown as { contentEl: HTMLElement }).contentEl;
	const role = <T extends HTMLElement>(r: string) => root.querySelector<T>(`[data-role="${r}"]`) as T;
	/* As a person types: the field has the focus and sends input, not change. */
	const type = (text: string) => {
		const n = role<HTMLTextAreaElement>("page-notes");
		n.focus();
		n.value = text;
		n.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
	};
	/* A mouse press: the browser moves the focus (and sends change first) unless pointerdown was prevented. */
	const press = async (r: string) => {
		const b = role<HTMLButtonElement>(r);
		const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
		b.dispatchEvent(down);
		if (!down.defaultPrevented) { const n = role<HTMLTextAreaElement>("page-notes"); n.dispatchEvent(new Event("change", { bubbles: true })); n.blur(); await settle(); }
		b.click();
		await settle();
	};
	const wait = async () => { w.timers.run(LOOK_MS); w.timers.run(COPY_MS); await settle(); };
	const notes = async (b: ArrayBuffer | undefined) => (b ? ((await deckFromBytes(b)) as { pages: { notes?: string }[] }).pages[0]?.notes : undefined);
	const file = () => notes((w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes);
	const copy = () => notes(w.copies.kept.get("a.deck")?.bytes);
	const quit = async () => { const p: Promise<unknown>[] = []; for (const f of quits) f({ addPromise: (x) => void p.push(x) }); await Promise.all(p); };
	return { w, leaf, role, type, press, wait, file, copy, quit };
}

describe("notes typed and the field not left", () => {
	it("K47 the save button is not grey while the notes are not in the file", async () => {
		const o = await open();
		o.type("My speech"); await o.wait();
		expect(o.role<HTMLButtonElement>("tb-save").disabled).toBe(false);
	});
	it("K47 a press on the save button puts them into the file", async () => {
		const o = await open();
		await o.press("add-text"); o.role("overlay"); await o.wait();
		(o.leaf.view as unknown as { tab: { editor: { setSelection(i: string[]): void } } }).tab.editor.setSelection([]);
		o.type("My speech"); await o.wait();
		expect(o.role<HTMLButtonElement>("tb-save").disabled).toBe(false);
		await o.press("tb-save"); await until(() => o.role<HTMLButtonElement>("tb-save").disabled);
		expect(await o.file()).toBe("My speech");
	});
	it("K47 closing the tab after that save asks, or leaves a copy", async () => {
		const o = await open();
		await o.press("add-text"); await o.wait();
		(o.leaf.view as unknown as { tab: { editor: { setSelection(i: string[]): void } } }).tab.editor.setSelection([]);
		o.type("My speech");
		await o.press("tb-save"); await o.wait();
		o.leaf.detach(); await settle();
		expect([await o.file(), await o.copy(), FakeModal.made.length > 0]).toContain(FakeModal.made.length ? true : "My speech");
	});
	it("F06 quitting keeps them in the working copy", async () => {
		const o = await open();
		o.type("My speech"); await o.wait(); await o.quit();
		expect((await o.copy()) ?? (await o.file())).toBe("My speech");
	});
	it("K47 control: leaving the field first, all is kept", async () => {
		const o = await open();
		o.type("My speech");
		o.role("page-notes").dispatchEvent(new Event("change", { bubbles: true })); await settle(); await o.wait();
		expect(o.role<HTMLButtonElement>("tb-save").disabled).toBe(false);
		await o.press("tb-save"); await o.wait();
		expect(await o.file()).toBe("My speech");
	});
});
