// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Deck } from "../../src/core/model/types";
import { masterView } from "../../src/editor/master";
import { cleanUp, click, open, openPage, pageOf, press, role, tick, undo } from "./page-props-helpers";

cleanUp();

const PAGE_ROLES = ["page-bg-color", "page-bg-image", "page-skip", "page-section", "page-notes", "page-no-master"];
const item = (h: { root: Element }): HTMLElement => role<HTMLElement>(h.root, "master-item") as HTMLElement;
const shown = (h: { root: Element }): { id: string | undefined; cls: string; master: string | undefined }[] =>
	Array.from(h.root.querySelectorAll<HTMLElement>("[data-role=slide] [data-id]")).map((n) => ({ id: n.dataset.id, cls: n.classList.contains("mel") ? "mel" : n.classList.contains("el") ? "el" : "", master: n.dataset.master }));
const ids = (h: { root: Element }): (string | undefined)[] => shown(h).map((n) => n.id);
const hidden = (h: { root: Element }, r: string): boolean => (role<HTMLElement>(h.root, r) as HTMLElement).hidden;
const masterIds = (h: { ed: { deck: unknown } }): string[] => ((h.ed.deck as { master?: { elements: { id: string }[] } }).master?.elements ?? []).map((e) => e.id);

async function pickEl(root: Element, id: string): Promise<void> {
	const box = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === id);
	if (!box) throw new Error(`no element ${id}`);
	for (const type of ["pointerdown", "pointerup"]) box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 10, pointerId: 1 }));
	await tick();
}

describe("K26 the master button in the page list", () => {
	it("K26 the button is under the page list, in the same column, and says Master when the deck has a master that is on", async () => {
		const h = await open();
		expect(item(h).textContent).toBe("母版");
		const list = h.root.querySelector('[data-role="page-panel"]') as HTMLElement;
		expect(list.contains(item(h))).toBe(false);
		expect(list.parentElement?.lastElementChild?.contains(item(h))).toBe(true);
	});

	it("K26 the button of a deck without a master says + Master", async () => {
		const h = await open({ master: false });
		expect(item(h).textContent).toBe("＋ 母版");
	});

	it("K26 the labels are English in an English editor", async () => {
		const h = await open({ lang: "en" });
		expect(item(h).textContent).toBe("Master");
		click(item(h));
		await tick();
		expect(item(h).textContent).toBe("Finish editing");
		expect(role(h.root, "master-bar-done")?.textContent).toBe("Done, back to the slide");
	});
});

describe("K26 entering master editing", () => {
	it("K26 pressing the button starts master editing on the same page and the button says Finish editing", async () => {
		const h = await open();
		await openPage(h, 1);
		click(item(h));
		await tick();
		expect(h.ed.masterEdit).toBe(true);
		expect(h.ed.pageId).toBe("p2");
		expect(item(h).textContent).toBe("完成編輯");
	});

	it("K26 the canvas draws only the master's elements, as ordinary selectable elements without the master mark", async () => {
		const h = await open();
		expect(ids(h)).toEqual(["m1", "c1"]);
		expect(shown(h)[0]).toMatchObject({ cls: "mel", master: "true" });
		click(item(h));
		await tick();
		expect(shown(h)).toEqual([{ id: "m1", cls: "el", master: undefined }]);
		click(item(h));
		await tick();
		expect(ids(h)).toEqual(["m1", "c1"]);
		expect(shown(h)[0]).toMatchObject({ cls: "mel", master: "true" });
	});

	it("K26 a page that does not use the master shows the master's elements while it is edited", async () => {
		const h = await open();
		await openPage(h, 3);
		expect(ids(h)).toEqual([]);
		click(item(h));
		await tick();
		expect(ids(h)).toEqual(["m1"]);
	});

	it("K26 the orange frame and the bar with its finish button show while editing and are gone afterwards", async () => {
		const h = await open();
		expect(hidden(h, "master-frame")).toBe(true);
		expect(hidden(h, "master-bar")).toBe(true);
		click(item(h));
		await tick();
		expect(hidden(h, "master-frame")).toBe(false);
		expect(hidden(h, "master-bar")).toBe(false);
		expect(role(h.root, "master-bar")?.querySelector('[data-role="master-bar-done"]')).not.toBeNull();
		click(item(h));
		await tick();
		expect(hidden(h, "master-frame")).toBe(true);
		expect(hidden(h, "master-bar")).toBe(true);
	});

	it("K26 the frame is orange and takes no pointer", async () => {
		const h = await open();
		const frame = role<HTMLElement>(h.root, "master-frame") as HTMLElement;
		expect(frame.parentElement?.getAttribute("data-role")).toBe("slide");
		const css = (await import("node:fs")).readFileSync("src/editor/editor.css", "utf8");
		expect(css).toMatch(/\.dje-master-frame \{[^}]*outline: 3px solid #c08a33[^}]*pointer-events: none/);
	});

	it("K26 with nothing selected the panel is the master's: no page controls, a finish button", async () => {
		const h = await open();
		click(item(h));
		await tick();
		for (const r of PAGE_ROLES) expect(role(h.root, r), r).toBeNull();
		expect(role(h.root, "master-panel-done")).not.toBeNull();
		expect(role(h.root, "prop-tab")).toBeNull();
	});

	it("K26 a master element can be selected, shows the element panel, and the master panel comes back when it is let go", async () => {
		const h = await open();
		click(item(h));
		await tick();
		await pickEl(h.root, "m1");
		expect(h.ed.selIds).toEqual(["m1"]);
		expect(role(h.root, "prop-tab")).not.toBeNull();
		expect(role(h.root, "master-panel-done")).toBeNull();
		h.ed.setSelection([]);
		expect(role(h.root, "master-panel-done")).not.toBeNull();
		expect(role(h.root, "prop-tab")).toBeNull();
	});

	it("K26 the page's own element cannot be selected while the master is edited", async () => {
		const h = await open();
		click(item(h));
		await tick();
		expect(h.root.querySelector('[data-id="c1"]')).toBeNull();
		h.ed.setSelection(["c1"]);
		expect(h.ed.selIds).toEqual([]);
	});

	it("K26 starting clears the selection and closes the palette", async () => {
		const h = await open();
		h.ed.setSelection(["c1"]);
		h.ed.propsState.palette = { role: "text-color", index: 0 };
		click(item(h));
		await tick();
		expect(h.ed.selIds).toEqual([]);
		expect(h.ed.propsState.palette).toBeNull();
		expect(role(h.root, "palette")).toBeNull();
	});

	it("K26 starting on a deck with the master off or missing switches it on, creating it empty if needed, as one undo step", async () => {
		const h = await open({ master: false });
		click(item(h));
		await tick();
		expect(h.ed.masterEdit).toBe(true);
		expect(h.ed.deck.master).toEqual({ on: true, flatten: false, elements: [] });
		await undo(h);
		expect(h.ed.masterEdit).toBe(false);
		expect(h.ed.deck.master).toBeUndefined();
		expect(item(h).textContent).toBe("＋ 母版");
	});

	it("K26 a master that exists but is off keeps its elements when it is switched on", async () => {
		const h = await open();
		(h.ed.deck as unknown as { master: { on: boolean } }).master.on = false;
		await h.ed.render();
		expect(item(h).textContent).toBe("＋ 母版");
		click(item(h));
		await tick();
		expect(masterIds(h)).toEqual(["m1"]);
		expect((h.ed.deck.master as { on: boolean }).on).toBe(true);
		expect(ids(h)).toEqual(["m1"]);
	});

	it("K26 starting on a deck that already has the master on takes no undo step", async () => {
		const h = await open();
		pageOf(h.ed, 0).bg = "AAAAAA";
		click(item(h));
		await tick();
		await undo(h);
		expect(pageOf(h.ed, 0).bg).toBe("AAAAAA");
	});
});

describe("K26 what is put into the master shows on every page", () => {
	it("K26 a text box inserted while editing goes into the master, not the page, and shows on the pages that use the master", async () => {
		const h = await open();
		click(item(h));
		await tick();
		click(role(h.root, "add-text"));
		await tick();
		expect(masterIds(h)).toHaveLength(2);
		expect((pageOf(h.ed, 0).elements as unknown[]).length).toBe(1);
		const added = masterIds(h)[1] as string;
		click(item(h));
		await tick();
		await openPage(h, 1);
		expect(ids(h)).toContain(added);
		await openPage(h, 3);
		expect(ids(h)).not.toContain(added);
	});

	it("K26 a master element deleted with the key is gone from every page", async () => {
		const h = await open();
		click(item(h));
		await tick();
		h.ed.setSelection(["m1"]);
		const { deleteSelected } = await import("../../src/editor/actions");
		deleteSelected(h.ed);
		await tick();
		expect(masterIds(h)).toEqual([]);
		click(item(h));
		await tick();
		await openPage(h, 1);
		expect(ids(h)).toEqual([]);
	});

	it("K26 undo while editing the master takes the last change back and stays in master editing", async () => {
		const h = await open();
		click(item(h));
		await tick();
		click(role(h.root, "add-text"));
		await tick();
		expect(masterIds(h)).toHaveLength(2);
		await undo(h);
		expect(masterIds(h)).toEqual(["m1"]);
		expect(h.ed.masterEdit).toBe(true);
		expect(ids(h)).toEqual(["m1"]);
	});

	it("K26 the thumbnails of the page list show the change made to the master", async () => {
		const h = await open();
		click(item(h));
		await tick();
		click(role(h.root, "add-text"));
		await tick();
		await h.ed.thumbsSettled();
		const thumb = h.root.querySelectorAll<HTMLElement>('[data-role="page-thumb"]')[1] as HTMLElement;
		expect(thumb.querySelectorAll(".mel").length).toBe(2);
	});
});

describe("K26 finishing goes back to the page that was shown", () => {
	for (const [name, r] of [["the page list's button", "master-item"], ["the bar's button", "master-bar-done"], ["the panel's button", "master-panel-done"]] as const) {
		it(`K26 ${name} leaves master editing and shows the same page with the master as an underlay`, async () => {
			const h = await open();
			await openPage(h, 2);
			click(item(h));
			await tick();
			await press(h, r);
			expect(h.ed.masterEdit).toBe(false);
			expect(h.ed.pageId).toBe("p3");
			expect(item(h).textContent).toBe("母版");
			expect(h.root.querySelectorAll(".mel").length).toBe(1);
			expect(role(h.root, "page-skip")).not.toBeNull();
		});
	}

	it("K26 leaving clears the selection of the master element", async () => {
		const h = await open();
		click(item(h));
		await tick();
		h.ed.setSelection(["m1"]);
		click(item(h));
		await tick();
		expect(h.ed.selIds).toEqual([]);
		expect(h.root.querySelector('[data-role="selection-box"]')).toBeNull();
	});

	it("K26 opening a page of the list leaves master editing and shows that page", async () => {
		const h = await open();
		click(item(h));
		await tick();
		await openPage(h, 2);
		expect(h.ed.masterEdit).toBe(false);
		expect(h.ed.pageId).toBe("p3");
		expect(ids(h)).toEqual(["m1"]);
		expect(hidden(h, "master-bar")).toBe(true);
	});

	it("K26 opening the page that was shown also leaves master editing and draws that page", async () => {
		const h = await open();
		click(item(h));
		await tick();
		expect(ids(h)).toEqual(["m1"]);
		await openPage(h, 0);
		expect(h.ed.masterEdit).toBe(false);
		expect(ids(h)).toEqual(["m1", "c1"]);
	});

	it("K26 entering a second time starts on the same page again", async () => {
		const h = await open();
		await openPage(h, 1);
		for (let i = 0; i < 3; i++) {
			click(item(h));
			await tick();
		}
		expect(h.ed.masterEdit).toBe(true);
		expect(h.ed.pageId).toBe("p2");
	});

	it("K26 the page list still marks the page that was shown while the master is edited", async () => {
		const h = await open();
		await openPage(h, 1);
		click(item(h));
		await tick();
		const items = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]'));
		expect(items.map((n) => n.dataset.active)).toEqual(["false", "true", "false", "false", "false"]);
	});

	it("K26 text being edited when the master editing starts is kept on the page element", async () => {
		const h = await open();
		const { startTextEdit } = await import("../../src/editor/text-edit");
		h.ed.setSelection(["c1"]);
		startTextEdit(h.ed, h.ed.elements()[0] as never);
		await tick();
		expect(h.ed.editing).toBe("c1");
		click(item(h));
		await tick();
		expect(h.ed.editing).toBeNull();
		expect(h.ed.textEdit).toBeNull();
		expect(h.ed.masterEdit).toBe(true);
	});
});

describe("K26 the view the canvas is drawn from", () => {
	const base = (): Deck => ({
		master: { on: true, flatten: false, elements: [{ id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10 }] },
		pages: [{ id: "a", elements: [{ id: "e1", type: "shape", shape: "rect", x: 0, y: 0, w: 5, h: 5 }] }, { id: "b", elements: [] }],
	} as unknown as Deck);

	it("K26 the open page takes the master's elements, the master is emptied, other pages and the deck are untouched", () => {
		const d = base();
		const v = masterView(d, 0);
		expect(v.pages[0]?.elements.map((e) => e.id)).toEqual(["m1"]);
		expect(v.master?.elements).toEqual([]);
		expect(v.pages[1]).toBe(d.pages[1]);
		expect(d.pages[0]?.elements.map((e) => e.id)).toEqual(["e1"]);
		expect(d.master?.elements).toHaveLength(1);
	});

	it("K26 a deck without a master gives an empty page, and a page that does not exist gives the deck itself", () => {
		const d = base();
		delete d.master;
		expect(masterView(d, 0).pages[0]?.elements).toEqual([]);
		expect(masterView(d, 9)).toBe(d);
	});
});
