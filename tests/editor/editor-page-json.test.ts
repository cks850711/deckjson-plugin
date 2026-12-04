// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { area, cleanUp, click, edit, marked, open, openPage, openPanel, pressRole, role, select, shown, text0, tick, typeIn, wait } from "./json-helpers";

cleanUp();

const name = (h: { root: Element }): string => role(h.root, "page-json-name")?.textContent ?? "";

describe("K38 the page JSON panel reads out the page", () => {
	it("K38 the panel is closed until the button is pressed, and the button is in the page panel", async () => {
		const h = await open();
		expect(shown(h)).toBe(false);
		expect(role(h.root, "page-json-open")).not.toBeNull();
		await openPanel(h);
		expect(shown(h)).toBe(true);
	});

	it("K38 it shows this page as laid-out JSON with the pictures hidden and the page's name in the title", async () => {
		const h = await open();
		await openPanel(h);
		const t = text0(h);
		expect(t).toContain("\n");
		expect(t).toContain('"Hello JSON"');
		expect(t).not.toContain("QUJD");
		expect(t.match(/@asset:[0-9a-f]{16} \(2KB\)/g)).toHaveLength(2);
		expect(name(h)).toBe(" — main");
	});

	it("K38 a page without a name is called Page and its number, a master is called Master", async () => {
		const h = await open();
		await openPage(h, 2);
		await openPanel(h);
		expect(name(h)).toBe(" — 頁 3");
		click(role(h.root, "master-item"));
		await wait();
		expect(name(h)).toBe(" — 母版");
	});

	it("K38 the English interface says Slide 3 and Master", async () => {
		const h = await open({ lang: "en" });
		await openPage(h, 2);
		await openPanel(h);
		expect(name(h)).toBe(" — Slide 3");
	});

	it("K38 opening it reads the page again and puts the caret at the end, without taking the focus", async () => {
		const h = await open();
		await openPanel(h);
		expect(area(h).selectionStart).toBe(text0(h).length);
		expect(document.activeElement).not.toBe(area(h));
		await select(h, "t1");
		await openPage(h, 1);
		expect(document.activeElement).not.toBe(area(h));
	});

	it("K38 the button is also in the panel of a selected element and in the master's panel", async () => {
		const h = await open();
		await select(h, "t1");
		expect(role(h.root, "page-json-open")).not.toBeNull();
		await pressRole(h, "page-json-open");
		expect(shown(h)).toBe(true);
		await pressRole(h, "page-json-close");
		await select(h);
		click(role(h.root, "master-item"));
		await wait();
		expect(role(h.root, "page-json-open")).not.toBeNull();
		await pressRole(h, "page-json-open");
		expect(name(h)).toBe(" — 母版");
		expect(text0(h)).toContain('"mt1"');
		expect(text0(h)).not.toContain('"t1"');
	});

	it("K38 the close button closes it and opening again reads the page again", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, "Hello JSON", "typed");
		await pressRole(h, "page-json-close");
		expect(shown(h)).toBe(false);
		await openPanel(h);
		expect(text0(h)).toContain("Hello JSON");
	});
});

describe("K38 the panel follows the deck", () => {
	it("K38 a change made elsewhere shows in the text at once", async () => {
		const h = await open();
		await openPanel(h);
		h.ed.elements()[0]!.x = 321;
		h.ed.commitUndo();
		await h.ed.render();
		expect(text0(h)).toContain('"x": 321');
	});

	it("K38 another page shows its JSON and its name", async () => {
		const h = await open();
		await openPanel(h);
		await openPage(h, 1);
		expect(text0(h)).toContain("Second page");
		expect(name(h)).toBe(" — second");
	});

	it("K38 entering the master shows the master's elements and leaving shows the page again", async () => {
		const h = await open();
		await openPanel(h);
		click(role(h.root, "master-item"));
		await wait();
		expect(JSON.parse(text0(h))).toEqual({ elements: [expect.objectContaining({ id: "mt1" })] });
		click(role(h.root, "master-bar-done"));
		await wait();
		expect(name(h)).toBe(" — main");
	});

	it("K38 text that was typed is not read over, on a change of page or of selection, and the title stays", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, "Hello JSON", "typed but not applied");
		await openPage(h, 1);
		expect(text0(h)).toContain("typed but not applied");
		expect(name(h)).toBe(" — main");
		await select(h, "q1");
		expect(text0(h)).toContain("typed but not applied");
	});

	it("K38 the refresh button throws the typed text away", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, "Hello JSON", "typed");
		await pressRole(h, "page-json-refresh");
		expect(text0(h)).toContain("Hello JSON");
		await select(h, "s1");
		h.ed.elements()[1]!.x = 5;
		await h.ed.render();
		expect(text0(h)).toContain('"x": 5');
	});
});

describe("K38 an element or a cell that is selected is marked in the text", () => {
	it("K38 one selected element has its own object marked, whatever its kind", async () => {
		const h = await open();
		await openPanel(h);
		for (const id of ["t1", "s1", "im1", "tb1"]) {
			await select(h, id);
			expect(JSON.parse(marked(h)), id).toMatchObject({ id });
		}
	});

	it("K38 a picture's object is marked with the hidden form of the picture", async () => {
		const h = await open();
		await openPanel(h);
		await select(h, "im1");
		expect(marked(h)).toMatch(/@asset:/);
	});

	it("K38 no selection and several selected mark nothing new and leave the old mark", async () => {
		const h = await open();
		await openPanel(h);
		expect(marked(h)).toBe("");
		await select(h);
		await select(h, "t1", "s1");
		expect(marked(h)).toBe("");
		await select(h, "t1");
		await select(h);
		expect(JSON.parse(marked(h))).toMatchObject({ id: "t1" });
		await select(h, "t1", "s1");
		expect(JSON.parse(marked(h))).toMatchObject({ id: "t1" });
	});

	it("K38 opening the panel with an element already selected marks it", async () => {
		const h = await open();
		await select(h, "s1");
		await openPanel(h);
		expect(JSON.parse(marked(h))).toMatchObject({ id: "s1" });
	});

	it("K38 an element of the master is marked while the master is edited", async () => {
		const h = await open();
		click(role(h.root, "master-item"));
		await wait();
		await openPanel(h);
		await select(h, "mt1");
		expect(JSON.parse(marked(h))).toMatchObject({ id: "mt1" });
	});

	it("K38 the mark moves with the typed text when the text was changed", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, '"Hello JSON"', '"A much longer typed text than before"');
		await select(h, "s1");
		expect(JSON.parse(marked(h))).toMatchObject({ id: "s1" });
	});

	it("K38 a cell that is edited has its own object marked, and it stays marked after the edit ends", async () => {
		const h = await open();
		await openPanel(h);
		await select(h, "tb1");
		const ed = h.ed;
		ed.cellEdit = { id: "tb1", r: 1, c: 2, sel: null, root: null, src: [], pushed: false, snap: ed.snapshot(), composing: false, compEnd: 0 };
		ed.editing = "tb1";
		await ed.render();
		expect(JSON.parse(marked(h))).toMatchObject({ text: "B3" });
		const { commitCellEdit } = await import("../../src/editor/cell-edit");
		commitCellEdit(ed);
		await tick();
		await wait();
		expect(JSON.parse(marked(h))).toMatchObject({ text: "B3" });
	});
});

describe("K38 the panel does not break what else the editor does", () => {
	it("K38 typing in the panel's text area leaves the selection and the deck alone, and keys there are the text's", async () => {
		const h = await open();
		await select(h, "t1");
		await openPanel(h);
		area(h).focus();
		typeIn(h, "x");
		const e = new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true });
		expect(h.ed.handleKey(e)).toBe(false);
		expect(h.ed.selIds).toEqual(["t1"]);
		expect(h.ed.elements()).toHaveLength(5);
	});
});
