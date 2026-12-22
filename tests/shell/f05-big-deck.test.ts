// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes, deckToBytes } from "../../src/core/io/container";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { VIEW_TYPE_DECK } from "../../src/shell/deck-view";
import { installFakeCanvas } from "../core/render-dom";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { bytesOf, deckWith, rig, settle, until, type Rec } from "./doc-rig";
import { makeWorld } from "./f08-world";

installFakeCanvas();
afterEach(() => {
	resetFakes();
	vi.restoreAllMocks();
});

/* A deck whose JSON as one string is longer than a string can be still has to be saved, copied and asked about.
   Here the ceiling is lowered so that a small deck is over it; f08-review-mini.test.ts runs into the real one. */
const picture = (fill: string, at?: number): string => {
	const data = fill.repeat(136_000);
	return `data:image/png;base64,${at === undefined ? data : `${data.slice(0, at)}Z${data.slice(at + 1)}`}`;
};
const PIC = picture("A");
const CEILING = 2_000_000;

function lowerCeiling(): void {
	const real = JSON.stringify.bind(JSON) as (...args: unknown[]) => string | undefined;
	vi.spyOn(JSON, "stringify").mockImplementation(((...args: unknown[]) => {
		const out = real(...args);
		if (out !== undefined && out.length > CEILING) throw new RangeError("Invalid string length");
		return out;
	}) as typeof JSON.stringify);
}

interface Page {
	bgImage: string;
	elements: { text?: string; paras?: { runs: { text: string }[] }[] }[];
}
interface Paged {
	pages: Page[];
}

const forty = (): Rec => ({
	...deckWith("a"),
	pages: Array.from({ length: 40 }, (_, i) => ({
		id: `p${String(i)}`,
		bgImage: PIC,
		elements: [{ id: `t${String(i)}`, type: "text", x: 40, y: 40, w: 300, h: 60, paras: [{ runs: [{ text: `Item ${String(i)}` }] }] }],
	})),
});
const read = async (bytes: ArrayBuffer): Promise<Paged> => (await deckFromBytes(bytes)) as Paged;
const textOf = (page: Page | undefined): string | undefined => page?.elements[0]?.paras?.[0]?.runs[0]?.text;

describe("F05 forty pages sharing one picture, over what one string holds", () => {
	it("F05 opens, takes one letter, saves, and reads back right; F06 the next change is kept and asked about", async () => {
		lowerCeiling();
		const w = await makeWorld();
		(w.files.get("a.deck") as { bytes: ArrayBuffer }).bytes = await bytesOf(forty());
		const leaf = w.workspace.tab();
		w.workspace.setActiveLeaf(leaf);
		await leaf.setViewState({ type: VIEW_TYPE_DECK, state: { file: "a.deck" } });
		const view = leaf.view as unknown as { contentEl: HTMLElement; save(): Promise<void>; tab: { editor: { deck: Paged; root?: HTMLElement } | null; dirty: boolean } };
		await until(() => !!view.tab.editor);
		await settle(100);
		const type = async (text: string) => {
			const run = view.tab.editor?.deck.pages[0]?.elements[0]?.paras?.[0]?.runs[0];
			if (!run) throw new Error("no text");
			run.text = text;
			(view.contentEl.firstElementChild as HTMLElement).dispatchEvent(new Event("input", { bubbles: true }));
			w.timers.run(LOOK_MS);
		};

		await type("Item 0!");
		expect(view.tab.dirty).toBe(true);
		await view.save();
		expect(view.tab.dirty).toBe(false);
		const saved = await read(w.files.get("a.deck")!.bytes);
		expect(saved.pages.map(textOf)).toEqual(["Item 0!", ...Array.from({ length: 39 }, (_, i) => `Item ${String(i + 1)}`)]);
		expect(saved.pages.every((p) => p.bgImage === PIC)).toBe(true);

		await type("Item 0?");
		w.timers.run(COPY_MS);
		await until(() => w.copies.kept.has("a.deck"));
		expect(textOf((await read(w.copies.kept.get("a.deck")!.bytes)).pages[0])).toBe("Item 0?");
		leaf.detach();
		await until(() => FakeModal.made.length > 0);
		expect(FakeModal.made).toHaveLength(1);
		expect(w.workspace.leaves).toContain(leaf);
		expect(FakeNotice.made).toHaveLength(0);
	});
});

const slide = (a: string, b: string): Rec => ({
	...deckWith("a"),
	pages: [
		{ id: "p1", bgImage: a, elements: [] },
		{ id: "p2", bgImage: b, elements: [] },
	],
});

describe("F05 what counts as a change to pictures", () => {
	const cases: [string, string, string][] = [
		["one picture replaced", picture("C"), picture("B")],
		["one character of a picture's data", picture("A", 68_000), picture("B")],
		["two pictures exchanged", picture("B"), PIC],
	];
	it.each(cases)("F05 %s is marked, saved and read back", async (_name, a, b) => {
		lowerCeiling();
		const r = await rig(slide(PIC, picture("B")));
		r.editor.deck = slide(a, b);
		r.doc.changed();
		r.timers.run(LOOK_MS);
		expect(r.doc.isDirty).toBe(true);
		expect(await r.doc.save()).toBe("saved");
		expect((await read(r.file.bytes)).pages.map((p) => p.bgImage)).toEqual([a, b]);
	});

	it("F02 pictures put back to what they were are no change: nothing is written and the copy goes", async () => {
		lowerCeiling();
		const r = await rig(slide(PIC, picture("B")));
		r.editor.deck = slide(picture("B"), PIC);
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.writes).toBe(1);
		r.editor.deck = slide(picture("A"), picture("B"));
		expect(r.doc.hasChanges()).toBe(false);
		expect(await r.doc.save()).toBe("unchanged");
		await r.doc.idle();
		expect(r.file.writes).toHaveLength(0);
		expect(r.copies.copy).toBeNull();
	});

	it("F05 the deck after a save is a change again when it goes back to what it was before", async () => {
		const r = await rig(deckWith("a"));
		r.editor.deck = deckWith("b");
		expect(await r.doc.save()).toBe("saved");
		r.editor.deck = deckWith("a");
		expect(r.doc.hasChanges()).toBe(true);
	});

	it("F05 the editor's own deck changed in place is still seen: the tab compares with a copy of its own", async () => {
		const r = await rig(deckWith("a"));
		r.deps.editor = () => ({ currentDeck: () => r.editor.deck }) as never;
		r.doc.begin(await bytesOf(deckWith("a")));
		(r.editor.deck.pages as { elements: { text: string }[] }[])[0]!.elements[0]!.text = "b";
		expect(r.doc.hasChanges()).toBe(true);
	});

	it("F05 one picture used many times is stored once and every use reads back", async () => {
		const bytes = await deckToBytes(forty());
		expect(bytes.byteLength).toBeLessThan(PIC.length);
		expect((await read(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)).pages.map((p) => p.bgImage)).toEqual(Array.from({ length: 40 }, () => PIC));
	});
});

describe("T03 a deck the editor cannot give", () => {
	const broken = async () => {
		const r = await rig(deckWith("a"));
		r.deps.editor = () => ({ currentDeck: () => { throw new Error("boom"); } }) as never;
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		return r;
	};

	it("F05 Mod+S says it did not save", async () => {
		const r = await broken();
		expect(await r.doc.save()).toBe("failed");
		expect(r.ui.failures).toEqual(["boom"]);
		expect(r.file.writes).toHaveLength(0);
	});

	it("T03 closing the tab asks instead of letting it go", async () => {
		const r = await broken();
		expect(await r.doc.confirmLeave()).toBe(false);
		expect(r.ui.leaveAsked).toBe(1);
	});

	it("F06 a copy that cannot be made of it is told, and closing does not throw", async () => {
		const r = await rig(deckWith("a"));
		r.editor.deck = deckWith("b");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.editor.currentDeck = () => { throw new Error("boom"); };
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.ui.copyFailures).toEqual(["boom"]);
		await r.doc.shutdown();
	});
});
