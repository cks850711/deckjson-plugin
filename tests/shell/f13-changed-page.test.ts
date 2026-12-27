// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { changedPage } from "../../src/shell/changed-page";
import { EditorTab, type TabHost } from "../../src/shell/editor-tab";
import { installFakeCanvas } from "../core/render-dom";
import { bytesOf, rig, until, type Rec } from "./doc-rig";

// F13: after "restore" the tab is on the page that was changed, the first one when there are more.

installFakeCanvas();

interface P extends Rec {
	id?: string;
}
const page = (id: string, text = id): P => ({ id, elements: [{ id: `e-${id}`, type: "text", x: 40, y: 40, w: 160, h: 60, text }] });
const deck = (...pages: P[]): Rec => ({ format: "deckjson", version: 1, pages });
const file = deck(page("a"), page("b"), page("c"), page("d"));
const at = (...pages: P[]) => changedPage(file, deck(...pages));

describe("F13 the first page that is different", () => {
	it("F13 one page changed, or several: the first of them", () => {
		expect(at(page("a"), page("b"), page("c", "new"), page("d"))).toBe(2);
		expect(at(page("a"), page("b", "new"), page("c"), page("d", "new"))).toBe(1);
	});

	it("F13 what belongs to the page without being on it counts: notes, background, not shown", () => {
		expect(at(page("a"), page("b"), page("c"), { ...page("d"), notes: "say this" })).toBe(3);
		expect(at(page("a"), { ...page("b"), bg: "000000" }, page("c"), page("d"))).toBe(1);
	});

	it("F13 a page that was added, at the end or in between: that page, not the ones that moved down", () => {
		expect(at(page("a"), page("b"), page("c"), page("d"), page("e"))).toBe(4);
		expect(at(page("a"), page("new"), page("b"), page("c"), page("d"))).toBe(1);
	});

	it("F13 a page that was removed: the one now in its place, or the last one", () => {
		expect(at(page("a"), page("c"), page("d"))).toBe(1);
		expect(at(page("b"), page("c"), page("d"))).toBe(0);
		expect(at(page("a"), page("b"), page("c"))).toBe(2);
	});

	it("F13 a page removed and a later one changed: the changed one", () => {
		expect(at(page("b"), page("c"), page("d", "new"))).toBe(2);
	});

	it("F13 pages in another order: the first place where the order is different", () => {
		expect(at(page("a"), page("d"), page("b"), page("c"))).toBe(1);
		expect(at(page("a"), page("b"), page("d"), page("c"))).toBe(2);
	});

	it("F13 another order and a page removed before it: where the order is different", () => {
		expect(at(page("b"), page("d"), page("c"))).toBe(1);
	});

	it("F13 another order and a changed page: the changed one, where it is now", () => {
		expect(at(page("d"), page("a"), page("b", "new"), page("c"))).toBe(2);
	});

	it("F13 no page is different (only settings of the deck), or it cannot be told: the first page", () => {
		expect(changedPage(file, { ...file, title: "another" })).toBe(0);
		expect(changedPage(null, file)).toBe(0);
		expect(changedPage(file, undefined)).toBe(0);
		expect(changedPage(file, { pages: [] })).toBe(0);
	});

	it("F13 ids the file does not have are made anew at every open and are no change", () => {
		const opened = (tag: string, third: string) =>
			deck(...["a", "b", third].map((text, i) => ({ ...page(`p-${tag}${String(i)}`, text), elements: [{ id: `x-${tag}${String(i)}`, type: "text", text }] })));
		expect(changedPage(opened("1", "c"), opened("2", "changed"))).toBe(2);
		expect(changedPage(opened("1", "c"), opened("2", "c"))).toBe(0);
	});

	it("F13 two pages with the same id are told apart by their order", () => {
		const twice = deck(page("a"), page("a", "second"), page("b"));
		expect(changedPage(twice, deck(page("a"), page("a", "second"), page("b", "new")))).toBe(2);
		expect(changedPage(twice, deck(page("a"), page("a", "changed"), page("b")))).toBe(1);
	});
});

describe("F13 the tab after restoring", () => {
	const open: EditorTab[] = [];
	afterEach(() => {
		for (const t of open.splice(0)) t.close();
		document.body.replaceChildren();
	});

	async function restore(onDisk: Rec, kept: Rec, answer = true) {
		const r = await rig(onDisk);
		r.ui.restoreAnswer = answer;
		r.copies.copy = { path: "Notes/talk.deck", savedAt: 1, baseHash: "h", bytes: await bytesOf(kept) };
		const root = document.body.appendChild(document.createElement("div"));
		const host: TabHost = { lang: "en", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(r.file.bytes) };
		const t = new EditorTab(root, host, undefined, r.deps);
		open.push(t);
		await t.open();
		await t.settled;
		return { ...r, t, root, shown: () => t.editor?.debugState().page };
	}

	it("F13 the changed page is open, marked in the list and drawn, and the edits still count as unsaved", async () => {
		const w = await restore(file, deck(page("a"), page("b"), page("c", "changed here"), page("d", "and here")));
		expect(w.shown()).toBe("c");
		await until(() => w.root.querySelector<HTMLElement>('[data-page-id="c"]')?.dataset.active === "true"); // the draw follows
		expect(w.root.querySelector('[data-role="slide"]')?.textContent).toContain("changed here");
		expect(w.root.querySelector<HTMLElement>('[data-page-id="c"]')?.dataset.active).toBe("true");
		expect(w.t.dirty).toBe(true);
	});

	it("F13 a deck whose file has no ids for its pages: the same", async () => {
		const bare = (...texts: string[]) => deck(...texts.map((text) => ({ elements: [{ type: "text", x: 40, y: 40, w: 160, h: 60, text }] })));
		const w = await restore(bare("one", "two", "three"), bare("one", "two changed", "three"));
		await until(() => (w.root.querySelector('[data-role="slide"]')?.textContent ?? "").includes("two changed"));
		expect(w.root.querySelector('[data-role="slide"]')?.textContent).toContain("two changed");
	});

	it("F13 not restored: the first page of the file", async () => {
		const w = await restore(file, deck(page("a"), page("b", "changed")), false);
		expect(w.shown()).toBe("a");
	});
});
