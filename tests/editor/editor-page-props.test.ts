// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { checked, cleanUp, click, enter, open, openPage, pageOf, press, role, swatch, tick, undo, value } from "./page-props-helpers";

cleanUp();

const PAGE_ROLES = ["page-bg-color", "page-bg-image", "page-skip", "page-section", "page-notes"];
const face = (h: { root: Element }): string => (role<HTMLElement>(h.root, "page-bg-color")?.style.background ?? "").toUpperCase();

describe("K25 the page panel is what nothing selected shows", () => {
	it("K25 with nothing selected the panel has the page's controls, the page and tools tabs and no element tabs", async () => {
		const h = await open();
		for (const r of PAGE_ROLES) expect(role(h.root, r), r).not.toBeNull();
		expect(Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab)).toEqual(["layout", "content"]);
		expect(role(h.root, "pos-x")).toBeNull();
	});

	it("K25 the master box is there only when the deck has a master that is on", async () => {
		expect(role((await open()).root, "page-no-master")).not.toBeNull();
		expect(role((await open({ master: false })).root, "page-no-master")).toBeNull();
	});

	it("K25 selecting an element swaps the page panel for the element's, deselecting brings it back", async () => {
		const h = await open();
		h.ed.setSelection(["c1"]);
		for (const r of PAGE_ROLES) expect(role(h.root, r), r).toBeNull();
		h.ed.setSelection([]);
		for (const r of PAGE_ROLES) expect(role(h.root, r), r).not.toBeNull();
	});

	it("K25 the page controls show the page that is open, and follow a change of page", async () => {
		const h = await open();
		expect(checked(h, "page-skip")).toBe(false);
		expect(checked(h, "page-section")).toBe(false);
		expect(role(h.root, "page-section-name")).toBeNull();
		expect(role(h.root, "page-bg-clear")).toBeNull();
		await openPage(h, 3);
		expect(checked(h, "page-skip")).toBe(true);
		expect(checked(h, "page-no-master")).toBe(true);
		expect(value(h, "page-section-name")).toBe("Wrap up");
		expect(value(h, "page-notes")).toBe("last page");
		expect(role(h.root, "page-bg-clear")).not.toBeNull();
		await openPage(h, 2);
		expect(face(h)).toBe("#F1F3F5");
		expect(value(h, "page-notes")).toBe("talk about X");
	});

	it("K25 a page just added (written without notes, as the reference does) shows an empty notes box", async () => {
		const h = await open();
		click(role(h.root, "add-page"));
		await tick();
		expect(pageOf(h.ed, 1).notes).toBeUndefined();
		expect(value(h, "page-notes")).toBe("");
		expect(role(h.root, "page-skip")).not.toBeNull();
	});

	it("K25 a master being edited has no page controls", async () => {
		const h = await open();
		h.ed.masterEdit = true;
		h.ed.setSelection([]);
		for (const r of PAGE_ROLES) expect(role(h.root, r), r).toBeNull();
	});

	it("K25 the panel offers its sections as a list other items can add to", async () => {
		const { PAGE_SECTIONS } = await import("../../src/editor/props-page");
		expect(PAGE_SECTIONS.length).toBeGreaterThanOrEqual(4);
	});
});

describe("K25 background colour", () => {
	it("K25 a colour from the palette is this page's colour only, in one undo step", async () => {
		const h = await open();
		await press(h, "page-bg-color");
		await swatch(h, "1F3A5F");
		expect(pageOf(h.ed, 0).bg).toBe("1F3A5F");
		expect(pageOf(h.ed, 1).bg).toBe("FFFFFF");
		expect(role(h.root, "palette")).toBeNull();
		await undo(h);
		expect(pageOf(h.ed, 0).bg).toBe("FFFFFF");
	});

	it("K25 the colour button shows the page's colour and the palette closes when the page changes", async () => {
		const h = await open();
		await press(h, "page-bg-color");
		await swatch(h, "E63946");
		expect(face(h)).toBe("#E63946");
		await press(h, "page-bg-color");
		expect(role(h.root, "palette")).not.toBeNull();
		await openPage(h, 1);
		expect(role(h.root, "palette")).toBeNull();
		expect(face(h)).not.toBe("#E63946");
	});

	it("K25 a code typed on the full range page works, in capitals", async () => {
		const h = await open();
		await press(h, "page-bg-color");
		click(role(h.root, "palette-tab", ["data-tab", "full"]));
		await tick();
		(role<HTMLInputElement>(h.root, "palette-hex") as HTMLInputElement).value = "abcdef";
		await press(h, "palette-apply");
		expect(pageOf(h.ed, 0).bg).toBe("ABCDEF");
	});

	it("K25 two colours in a row take two undo steps", async () => {
		const h = await open();
		await press(h, "page-bg-color");
		await swatch(h, "E63946");
		await press(h, "page-bg-color");
		await swatch(h, "1F3A5F");
		await undo(h);
		expect(pageOf(h.ed, 0).bg).toBe("E63946");
		await undo(h);
		expect(pageOf(h.ed, 0).bg).toBe("FFFFFF");
	});

	it("K25 selecting an element with the palette open leaves no palette when the page panel returns", async () => {
		const h = await open();
		await press(h, "page-bg-color");
		h.ed.setSelection(["c1"]);
		h.ed.setSelection([]);
		expect(role(h.root, "palette")).toBeNull();
	});
});

describe("K25 not shown", () => {
	it("K25 ticking marks the page, the page list dims it, and unticking deletes the key", async () => {
		const h = await open();
		await press(h, "page-skip");
		expect(pageOf(h.ed, 0).skip).toBe(true);
		expect(h.root.querySelectorAll('[data-role="page-item"]')[0]?.getAttribute("data-skip")).toBe("true");
		await press(h, "page-skip");
		expect("skip" in pageOf(h.ed, 0)).toBe(false);
	});

	it("K25 ticking and unticking takes two undo steps", async () => {
		const h = await open();
		await press(h, "page-skip");
		await press(h, "page-skip");
		await undo(h);
		expect(pageOf(h.ed, 0).skip).toBe(true);
		expect(checked(h, "page-skip")).toBe(true);
		await undo(h);
		expect("skip" in pageOf(h.ed, 0)).toBe(false);
		expect(checked(h, "page-skip")).toBe(false);
	});
});

describe("K25 no master on this page", () => {
	it("K25 ticking hides the master elements on this page only, unticking brings them back", async () => {
		const h = await open();
		expect(h.root.querySelector(".mel")).not.toBeNull();
		await press(h, "page-no-master");
		expect(pageOf(h.ed, 0).noMaster).toBe(true);
		expect(h.root.querySelector(".mel")).toBeNull();
		await openPage(h, 1);
		expect(h.root.querySelector(".mel")).not.toBeNull();
		await openPage(h, 3);
		await press(h, "page-no-master");
		expect("noMaster" in pageOf(h.ed, 3)).toBe(false);
		expect(h.root.querySelector(".mel")).not.toBeNull();
	});

	it("K25 master elements are marked as the master's, the page's own are not", async () => {
		const h = await open();
		const mel = Array.from(h.root.querySelectorAll<HTMLElement>(".mel"));
		expect(mel.map((n) => n.dataset.master)).toEqual(["true"]);
		expect(h.root.querySelector(".el[data-id]")?.getAttribute("data-master")).toBeNull();
	});

	it("K25 undo shows the master again", async () => {
		const h = await open();
		await press(h, "page-no-master");
		await undo(h);
		expect("noMaster" in pageOf(h.ed, 0)).toBe(false);
		expect(h.root.querySelector(".mel")).not.toBeNull();
	});
});

describe("K25 sections", () => {
	it("K25 ticking starts a section named after the page and shows its name field and the bar", async () => {
		const h = await open();
		await press(h, "page-section");
		expect(pageOf(h.ed, 0).section).toBe("cover");
		expect(value(h, "page-section-name")).toBe("cover");
		expect(h.root.querySelectorAll('[data-role="section-bar"]').length).toBe(3);
	});

	it("K25 a page with no name starts a section called Section and its number", async () => {
		const h = await open();
		await openPage(h, 4);
		await press(h, "page-section");
		expect(pageOf(h.ed, 4).section).toBe("章節 5");
		const en = await open({ lang: "en" });
		await openPage(en, 4);
		await press(en, "page-section");
		expect(pageOf(en.ed, 4).section).toBe("Section 5");
	});

	it("K25 renaming trims, cuts at 60 and falls back to the page name when emptied", async () => {
		const h = await open();
		await openPage(h, 1);
		await enter(h, "page-section-name", "  Overview  ");
		expect(pageOf(h.ed, 1).section).toBe("Overview");
		await enter(h, "page-section-name", "");
		expect(pageOf(h.ed, 1).section).toBe("intro");
		await enter(h, "page-section-name", "L".repeat(70));
		expect(pageOf(h.ed, 1).section).toBe("L".repeat(60));
	});

	it("K25 a name an earlier page has gets (2) and the field shows it at once", async () => {
		const h = await open();
		await openPage(h, 2);
		await press(h, "page-section");
		await enter(h, "page-section-name", "Intro");
		expect(pageOf(h.ed, 2).section).toBe("Intro (2)");
		expect(value(h, "page-section-name")).toBe("Intro (2)");
	});

	it("K25 taking the name of a later page renames the later page and leaves this field alone", async () => {
		const h = await open();
		await press(h, "page-section");
		await enter(h, "page-section-name", "Wrap up");
		expect(pageOf(h.ed, 0).section).toBe("Wrap up");
		expect(pageOf(h.ed, 3).section).toBe("Wrap up (2)");
		expect(value(h, "page-section-name")).toBe("Wrap up");
	});

	it("K25 unticking deletes the key and the bar, and undo brings the section back", async () => {
		const h = await open();
		await openPage(h, 1);
		await press(h, "page-section");
		expect("section" in pageOf(h.ed, 1)).toBe(false);
		expect(role(h.root, "page-section-name")).toBeNull();
		await undo(h);
		expect(pageOf(h.ed, 1).section).toBe("Intro");
		expect(value(h, "page-section-name")).toBe("Intro");
	});

	it("K25 the name field lets go of the focus once it is entered, so Ctrl+Z reaches the deck", async () => {
		const h = await open();
		await openPage(h, 1);
		const f = role<HTMLInputElement>(h.root, "page-section-name") as HTMLInputElement;
		f.focus();
		expect(document.activeElement).toBe(f);
		await enter(h, "page-section-name", "Overview");
		expect(document.activeElement).not.toBe(f);
	});

	it("K25 undo after renaming brings the old name back", async () => {
		const h = await open();
		await openPage(h, 1);
		await enter(h, "page-section-name", "Overview");
		await undo(h);
		expect(pageOf(h.ed, 1).section).toBe("Intro");
		expect(value(h, "page-section-name")).toBe("Intro");
	});

	it("K25 the name field limits what can be typed to 60 characters", async () => {
		const h = await open();
		await openPage(h, 1);
		expect(role(h.root, "page-section-name")?.getAttribute("maxlength")).toBe("60");
	});
});

describe("K25 notes", () => {
	it("K25 the notes are written when the box is left, with their line breaks, one undo step", async () => {
		const h = await open();
		await enter(h, "page-notes", "line one\nline two\n\nline four");
		expect(pageOf(h.ed, 0).notes).toBe("line one\nline two\n\nline four");
		await undo(h);
		expect(pageOf(h.ed, 0).notes).toBe("");
	});

	it("K25 emptying the box leaves the empty string and each page keeps its own note", async () => {
		const h = await open();
		await openPage(h, 2);
		await enter(h, "page-notes", "");
		expect(pageOf(h.ed, 2).notes).toBe("");
		await openPage(h, 3);
		expect(value(h, "page-notes")).toBe("last page");
	});

	it("K25 the notes box is a text area that holds Enter as a line break", async () => {
		const h = await open();
		expect(role(h.root, "page-notes")?.tagName).toBe("TEXTAREA");
	});

	it("K25 undo after a new note brings the old one back into the box", async () => {
		const h = await open();
		await openPage(h, 2);
		await enter(h, "page-notes", "replaced");
		await undo(h);
		expect(pageOf(h.ed, 2).notes).toBe("talk about X");
		expect(value(h, "page-notes")).toBe("talk about X");
	});
});

describe("K25 English interface", () => {
	it("K25 the page panel has English labels, and none of the Chinese source text is left", async () => {
		const h = await open({ lang: "en" });
		const text = h.root.querySelector<HTMLElement>('[data-role="props"]')?.textContent ?? "";
		expect(text).not.toMatch(/[㐀-鿿]/);
		expect(text).toContain("Speaker notes");
	});
});
