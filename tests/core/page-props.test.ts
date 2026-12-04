import { describe, expect, it } from "vitest";
import { clearPageBgImage, endSection, renameSection, setNotes, setPageBg, setPageBgImage, setPageFlag, startSection, uniqueSections } from "../../src/core/model/page-props";
import type { Page } from "../../src/core/model/types";

const page = (id: string, extra: Record<string, unknown> = {}): Page => {
	const p: Record<string, unknown> = { id, name: "", bg: "FFFFFF", notes: "", transition: null, elements: [], ...extra };
	return p as unknown as Page;
};
const sections = (pages: readonly Page[]): (string | undefined)[] => pages.map((p) => p.section);

describe("K25 page background", () => {
	it("K25 a colour is written to the page, in the deck's form", () => {
		const p = page("a");
		setPageBg(p, "1F3A5F");
		expect(p.bg).toBe("1F3A5F");
	});

	it("K25 no colour at all puts white back", () => {
		const p = page("a", { bg: "1F3A5F" });
		setPageBg(p, undefined);
		expect(p.bg).toBe("FFFFFF");
	});

	it("K25 a picture is kept as the data URL it came in, beside the colour", () => {
		const p = page("a", { bg: "123456" });
		setPageBgImage(p, "data:image/png;base64,AAAA");
		expect(p.bgImage).toBe("data:image/png;base64,AAAA");
		expect(p.bg).toBe("123456");
	});

	it("K25 clearing the picture deletes the key and leaves the colour", () => {
		const p = page("a", { bg: "123456", bgImage: "data:image/png;base64,AAAA" });
		clearPageBgImage(p);
		expect("bgImage" in p).toBe(false);
		expect(p.bg).toBe("123456");
	});
});

describe("K25 not shown and no master", () => {
	it("K25 switching a flag on writes true", () => {
		const p = page("a");
		setPageFlag(p, "skip", true);
		setPageFlag(p, "noMaster", true);
		expect(p.skip).toBe(true);
		expect(p.noMaster).toBe(true);
	});

	it("K25 switching a flag off deletes the key, it is never written as false", () => {
		const p = page("a", { skip: true, noMaster: true });
		setPageFlag(p, "skip", false);
		setPageFlag(p, "noMaster", false);
		expect("skip" in p).toBe(false);
		expect("noMaster" in p).toBe(false);
	});
});

describe("K25 sections", () => {
	it("K25 a section starts with the page's own name", () => {
		const pages = [page("a", { name: "Cover" }), page("b", { name: "Body" })];
		startSection(pages, 1, "Section 2");
		expect(sections(pages)).toEqual([undefined, "Body"]);
	});

	it("K25 a page with no name starts a section with the numbered label it is given", () => {
		const pages = [page("a"), page("b")];
		startSection(pages, 1, "章節 2");
		expect(pages[1]?.section).toBe("章節 2");
	});

	it("K25 ending a section deletes the key", () => {
		const pages = [page("a", { section: "A" }), page("b")];
		endSection(pages, 0);
		expect("section" in (pages[0] as object)).toBe(false);
	});

	it("K25 a new name loses the space at both ends", () => {
		const pages = [page("a", { section: "A" })];
		renameSection(pages, 0, "  Spaced out  ", "Section");
		expect(pages[0]?.section).toBe("Spaced out");
	});

	it("K25 an empty name falls back to the page's name, then to the given label", () => {
		const pages = [page("a", { name: "Cover", section: "A" }), page("b", { section: "B" })];
		renameSection(pages, 0, "   ", "Section");
		renameSection(pages, 1, "", "Section");
		expect(sections(pages)).toEqual(["Cover", "Section"]);
	});

	it("K25 a name is cut to 60 characters", () => {
		const pages = [page("a", { section: "A" })];
		renameSection(pages, 0, "L".repeat(70), "Section");
		expect(pages[0]?.section).toBe("L".repeat(60));
	});

	it("K25 a name an earlier page already has gets (2), the earlier page keeps it", () => {
		const pages = [page("a", { section: "Intro" }), page("b", { name: "x" }), page("c", { section: "Intro" })];
		renameSection(pages, 2, "Intro", "Section");
		expect(sections(pages)).toEqual(["Intro", undefined, "Intro (2)"]);
	});

	it("K25 three pages with one name become the name, (2) and (3), in page order", () => {
		const pages = [page("a", { section: "X" }), page("b", { section: "X" }), page("c", { section: "X" })];
		uniqueSections(pages);
		expect(sections(pages)).toEqual(["X", "X (2)", "X (3)"]);
	});

	it("K25 a name taken from a later page renames the later page, not this one", () => {
		const pages = [page("a", { section: "A" }), page("b", { section: "Wrap up" })];
		renameSection(pages, 0, "Wrap up", "Section");
		expect(sections(pages)).toEqual(["Wrap up", "Wrap up (2)"]);
	});

	it("K25 a number is found for the next free suffix, not just (2)", () => {
		const pages = [page("a", { section: "X" }), page("b", { section: "X (2)" }), page("c", { section: "X" })];
		uniqueSections(pages);
		expect(sections(pages)).toEqual(["X", "X (2)", "X (3)"]);
	});

	it("K25 unique names and pages without a section are left alone, and a blank section is dropped", () => {
		const pages = [page("a", { section: "A" }), page("b"), page("c", { section: "  " }), page("d", { section: "D" })];
		uniqueSections(pages);
		expect(sections(pages)).toEqual(["A", undefined, undefined, "D"]);
		expect("section" in (pages[2] as object)).toBe(false);
	});
});

describe("K25 notes", () => {
	it("K25 the notes are written as typed, line breaks included", () => {
		const p = page("a");
		setNotes(p, "line one\nline two\n\nline four");
		expect(p.notes).toBe("line one\nline two\n\nline four");
	});

	it("K25 empty notes are the empty string, the key stays", () => {
		const p = page("a", { notes: "old" });
		setNotes(p, "");
		expect(p.notes).toBe("");
	});
});
