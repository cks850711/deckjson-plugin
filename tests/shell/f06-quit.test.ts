// @vitest-environment happy-dom
/* F06, quitting Obsidian or closing its main window: no tab is closed and nothing is unloaded, the workspace only says
 * "quit" and waits for what is put into its tasks. Edits made less than the copy's quiet time ago must reach the
 * working copy through that, without a question and without touching the .deck file. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { COPY_MS, DeckDoc, LOOK_MS } from "../../src/shell/deck-doc";
import { installFakeCanvas } from "../core/render-dom";
import { dbl } from "../editor/format-helpers";
import { FakeModal, FakeNotice, flush, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, edit, rig, settle, until } from "./doc-rig";
import { makeWorld, type FakeLeaf, type World } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

/** Obsidian's Tasks, as 1.13.7 has it. */
class Tasks {
	readonly promises: Promise<unknown>[] = [];
	addPromise(p: Promise<unknown>): void {
		this.promises.push(p);
	}
	add(fn: () => Promise<unknown>): void {
		this.addPromise(fn());
	}
	isEmpty(): boolean {
		return this.promises.length === 0;
	}
	promise(): Promise<unknown> {
		return Promise.all(this.promises);
	}
}

async function world() {
	const w = await makeWorld();
	const listeners: ((tasks: Tasks) => void)[] = [];
	Object.assign(w.workspace, {
		on: (name: string, fn: (tasks: Tasks) => void) => {
			if (name === "quit") listeners.push(fn);
			return {};
		},
	});
	const quit = (): Tasks => {
		const tasks = new Tasks();
		for (const fn of listeners) fn(tasks);
		return tasks;
	};
	return { w, quit };
}

interface Shown {
	tab: { editor: { currentDeck(): unknown }; settled: Promise<void>; save(): Promise<string> };
	contentEl: HTMLElement;
}
const shown = (leaf: FakeLeaf) => leaf.view as unknown as Shown;

async function open(w: World, name = "a") {
	const leaf = w.workspace.tab();
	w.workspace.setActiveLeaf(leaf);
	await leaf.setViewState({ type: VIEW_TYPE_DECK, state: { file: `${name}.deck` } });
	await settle();
	return leaf;
}

/** A change nobody has looked at yet: no timer has run. */
async function change(leaf: FakeLeaf) {
	(shown(leaf).contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	await settle();
}

const elements = async (bytes: ArrayBuffer | undefined): Promise<number> => ((await deckFromBytes(bytes as ArrayBuffer)) as { pages: { elements: unknown[] }[] }).pages[0]?.elements.length ?? 0;
const copied = (w: World, name = "a") => elements(w.copies.kept.get(`${name}.deck`)?.bytes);
const fileBytes = (w: World, name = "a") => (w.files.get(`${name}.deck`) as { bytes: ArrayBuffer }).bytes;

describe("F06 quitting Obsidian", () => {
	it("F06 writes a change made just before into the working copy, asking nothing and leaving the file alone", async () => {
		const { w, quit } = await world();
		const leaf = await open(w);
		const file = fileBytes(w);
		await change(leaf);
		expect(w.copies.kept.size).toBe(0);
		await quit().promise();
		expect(await copied(w)).toBe(2);
		expect(fileBytes(w)).toBe(file);
		expect(FakeModal.made).toHaveLength(0);
	});

	it("F06 does it for every open deck tab, and one that cannot be written does not hold up the others", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { w, quit } = await world();
		const a = await open(w, "a");
		const b = await open(w, "b");
		await change(a);
		await change(b);
		const write = w.copies.write.bind(w.copies);
		w.copies.write = (copy) => (copy.path === "a.deck" ? Promise.reject(new Error("disk full")) : write(copy));
		/* Even telling the person fails: Obsidian would wait for ever if a task rejected. */
		vi.spyOn(FakeNotice.made, "push").mockImplementation(() => {
			throw new Error("no notice");
		});
		const tasks = quit();
		expect(tasks.promises).toHaveLength(2);
		await tasks.promise();
		expect(w.copies.kept.has("a.deck")).toBe(false);
		expect(await copied(w, "b")).toBe(2);
	});

	it("F06 puts nothing into the tasks when there is nothing to write: no change, or a copy that has it already", async () => {
		const { w, quit } = await world();
		const leaf = await open(w);
		expect(quit().isEmpty()).toBe(true);
		await change(leaf);
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await until(() => w.copies.kept.size === 1);
		await flush();
		expect(quit().isEmpty()).toBe(true);
	});

	it("F06 waits for a working copy that is being written", async () => {
		const { w, quit } = await world();
		const leaf = await open(w);
		await change(leaf);
		const write = w.copies.write.bind(w.copies);
		let release = (): void => undefined;
		const held = new Promise<void>((r) => (release = r));
		w.copies.write = async (copy) => {
			await held;
			await write(copy);
		};
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await settle();
		const tasks = quit();
		let over = false;
		void tasks.promise().then(() => (over = true));
		await settle();
		expect(tasks.isEmpty()).toBe(false);
		expect(over).toBe(false);
		release();
		await until(() => over);
		expect(await copied(w)).toBe(2);
	});

	it("F06 leaves the tab working, should the window stay after all", async () => {
		const { w, quit } = await world();
		const leaf = await open(w);
		await change(leaf);
		await quit().promise();
		await change(leaf);
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await settle();
		expect(await copied(w)).toBe(3);
		expect(await shown(leaf).tab.save()).toBe("saved");
		expect(await elements(fileBytes(w))).toBe(3);
	});

	it("F06 leaves a copy that waits for the person's answer exactly as it is", async () => {
		const { w, quit } = await world();
		const bytes = await bytesOf(deckWith("kept", "edits", "here"));
		w.copies.kept.set("a.deck", { path: "a.deck", savedAt: 1, baseHash: "x", bytes });
		await open(w);
		await until(() => FakeModal.made.length === 1);
		const tasks = quit();
		await tasks.promise();
		expect(tasks.isEmpty()).toBe(true);
		expect(w.copies.kept.get("a.deck")?.bytes).toBe(bytes);
		expect(w.copies.kept.get("a.deck")?.savedAt).toBe(1);
	});

	it("F06 does not write over a copy that is not the tab's", async () => {
		const { w, quit } = await world();
		const bytes = await bytesOf(deckWith("other"));
		const theirs = { path: "a.deck", savedAt: 1, baseHash: "x", bytes };
		w.copies.kept.set("a.deck", theirs);
		const r = await rig();
		const doc = new DeckDoc({ ...r.deps, copies: w.copies });
		doc.begin(r.file.bytes, true);
		edit(r, "changed");
		expect(doc.flush()).toBeNull();
		expect(w.copies.kept.get("a.deck")).toBe(theirs);
		expect(quit().isEmpty()).toBe(true);
	});

	it("F06 removes the copy when the change was taken back just before", async () => {
		const r = await rig();
		edit(r, "changed");
		await r.doc.flush();
		expect(r.copies.copy).not.toBeNull();
		edit(r, "a");
		await r.doc.flush();
		expect(r.copies.copy).toBeNull();
		expect(r.doc.flush()).toBeNull();
	});

	it("F06 waits for a save that is writing the file, although the copy has these edits already", async () => {
		const r = await rig();
		edit(r, "mine");
		await r.doc.flush();
		const write = r.file.write;
		let release = (): void => undefined;
		const held = new Promise<void>((done) => (release = done));
		r.file.write = async (bytes) => {
			await held;
			await write(bytes);
		};
		const saving = r.doc.save();
		let over = false;
		const waiting = r.doc.flush();
		expect(waiting).not.toBeNull();
		void waiting?.then(() => (over = true));
		await settle();
		expect(over).toBe(false);
		release();
		await until(() => over);
		expect(await saving).toBe("saved");
		expect(r.file.writes).toHaveLength(1);
		expect(r.copies.copy).toBeNull();
	});

	it("F06 writes the copy again for an edit that was taken back, lost its copy and was made again", async () => {
		const r = await rig();
		edit(r, "changed");
		await r.doc.flush();
		edit(r, "a");
		await r.doc.flush();
		edit(r, "changed");
		await r.doc.flush();
		expect(r.copies.copy).not.toBeNull();
	});

	it("F06 writes again when the change after the last copy is a new one", async () => {
		const r = await rig();
		edit(r, "one");
		await r.doc.flush();
		expect(r.doc.flush()).toBeNull();
		edit(r, "two");
		await r.doc.flush();
		expect(r.copies.writes).toBe(2);
	});

	it("F06 while a save asks about replacing the file, keeps the edits without waiting for the answer", async () => {
		const r = await rig();
		let answer = (_: boolean): void => undefined;
		r.ui.askOverwrite = () => {
			r.ui.overwriteAsked++;
			return new Promise<boolean>((done) => (answer = done));
		};
		const outside = await bytesOf(deckWith("outside"));
		r.file.bytes = outside;
		edit(r, "mine");
		const saving = r.doc.save();
		await until(() => r.ui.overwriteAsked === 1);
		let over = false;
		void r.doc.flush()?.then(() => (over = true));
		await until(() => over);
		expect(over).toBe(true);
		expect(r.copies.copy).not.toBeNull();
		expect(r.file.bytes).toBe(outside);
		answer(false);
		expect(await saving).toBe("cancelled");
	});

	it("F06 also when the save gets to its question only after the quit was said", async () => {
		const r = await rig();
		r.ui.askOverwrite = () => new Promise<boolean>(() => undefined);
		r.file.bytes = await bytesOf(deckWith("outside"));
		edit(r, "mine");
		void r.doc.save();
		let over = false;
		void r.doc.flush()?.then(() => (over = true));
		await until(() => over);
		expect(over).toBe(true);
		expect(r.copies.copy).not.toBeNull();
	});
});

/** The deck of the copy, as text, after `typing` changed the editor of a tab without any "input" the deck takes in. */
async function typedThenQuit(element: object, typing: (slide: HTMLElement) => Promise<void>): Promise<string> {
	const { w, quit } = await world();
	const file = w.files.get("a.deck") as { bytes: ArrayBuffer };
	file.bytes = await bytesOf({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [element] }] });
	const leaf = await open(w);
	await typing(shown(leaf).contentEl.querySelector('[data-role="slide"]') as HTMLElement);
	await quit().promise();
	return JSON.stringify(await deckFromBytes((w.copies.kept.get("a.deck") as { bytes: ArrayBuffer }).bytes));
}

/** Two presses on the table's cell, as a double-click; happy-dom has no layout, so the cell under the pointer is told. */
async function dblFirstCell(slide: HTMLElement): Promise<HTMLElement> {
	const td = slide.querySelector('[data-id="tb"] td') as HTMLElement;
	Object.assign(document, { elementsFromPoint: () => [td] });
	for (let i = 0; i < 2; i++) {
		for (const type of ["pointerdown", "pointerup"]) td.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: 60, pointerId: 1 }));
	}
	await settle();
	Reflect.deleteProperty(document, "elementsFromPoint");
	return slide.querySelector("td [contenteditable]") as HTMLElement;
}

const textNode = (block: HTMLElement): Text => block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT).nextNode() as Text;
const TEXT = { id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Item" }] }] };

describe("F06 quitting while text is being typed", () => {
	it("F06 has the text of a text box still open for editing", async () => {
		const copy = await typedThenQuit(TEXT, async (slide) => {
			const block = await dbl(slide, "t1");
			textNode(block).data = "Item typed";
			block.dispatchEvent(new InputEvent("input", { bubbles: true }));
		});
		expect(copy).toContain("Item typed");
	});

	it("F06 has the characters of an input method's composition in progress", async () => {
		const copy = await typedThenQuit(TEXT, async (slide) => {
			const block = await dbl(slide, "t1");
			block.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
			textNode(block).data = "Item 組字";
			block.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
		});
		expect(copy).toContain("Item 組字");
	});

	it("F06 has the text of a table cell still open for editing", async () => {
		const table = { id: "tb", type: "table", x: 40, y: 40, w: 300, h: 80, colW: [300], rowH: [80], cells: [[{ text: "Cell" }]] };
		const copy = await typedThenQuit(table, async (slide) => {
			const block = await dblFirstCell(slide);
			textNode(block).data = "Cell typed";
			block.dispatchEvent(new InputEvent("input", { bubbles: true }));
		});
		expect(copy).toContain("Cell typed");
	});
});
