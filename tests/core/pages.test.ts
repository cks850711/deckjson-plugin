import { describe, expect, it } from "vitest";
import { addPage, copyPage, dropSlot, movePage, newPage, pageRows, removePage } from "../../src/core/model/pages";
import type { Page } from "../../src/core/model/types";

const page = (id: string, extra: Record<string, unknown> = {}): Page => {
	const p: Record<string, unknown> = { id, bg: "FFFFFF", notes: "", transition: null, elements: [{ id: `${id}-e`, type: "text" }], ...extra };
	return p as unknown as Page;
};
const ids = (pages: readonly Page[]): string[] => pages.map((p) => p.id);

describe("K24 new page", () => {
	it("K24 a new page is empty, named '', white, with no transition, exactly as the reference writes it", () => {
		expect(newPage("p9")).toEqual({ id: "p9", name: "", bg: "FFFFFF", transition: null, elements: [] });
	});

	it("K24 adding a page puts it right after the given position and returns it", () => {
		const pages = [page("a"), page("b"), page("c")];
		const added = addPage(pages, "n", 0);
		expect(ids(pages)).toEqual(["a", "n", "b", "c"]);
		expect(pages[1]).toBe(added);
	});

	it("K24 adding after the last page puts the new page last", () => {
		const pages = [page("a"), page("b")];
		const added = addPage(pages, "n", 1);
		expect(ids(pages)).toEqual(["a", "b", "n"]);
		expect(pages[2]).toBe(added);
	});

	it("K24 adding after a position in the middle leaves the others in order", () => {
		const pages = [page("a"), page("b"), page("c")];
		addPage(pages, "n", 1);
		expect(ids(pages)).toEqual(["a", "b", "n", "c"]);
	});
});

describe("K24 copy page", () => {
	it("K24 the copy goes right after the original with a new page id and the same element ids", () => {
		const pages = [page("a"), page("b"), page("c")];
		const copy = copyPage(pages, 1, "b2");
		expect(ids(pages)).toEqual(["a", "b", "b2", "c"]);
		expect(copy?.id).toBe("b2");
		expect(copy?.elements.map((e) => e.id)).toEqual(["b-e"]);
	});

	it("K24 the copy is a deep copy: editing it leaves the original alone", () => {
		const pages = [page("a")];
		const copy = copyPage(pages, 0, "a2");
		expect(copy?.elements[0]).not.toBe(pages[0]?.elements[0]);
		(copy?.elements[0] as unknown as { x: number }).x = 5;
		expect((pages[0]?.elements[0] as unknown as { x?: number }).x).toBeUndefined();
	});

	it("K24 the copy keeps the section, the name and the not-shown flag", () => {
		const pages = [page("a", { section: "Part A", name: "Intro", skip: true })];
		const copy = copyPage(pages, 0, "a2");
		expect(copy).toMatchObject({ section: "Part A", name: "Intro", skip: true });
	});

	it("K24 copying a page that does not exist does nothing", () => {
		const pages = [page("a")];
		expect(copyPage(pages, 3, "x")).toBeNull();
		expect(copyPage(pages, -1, "x")).toBeNull();
		expect(ids(pages)).toEqual(["a"]);
	});
});

describe("K24 delete page", () => {
	it("K24 deleting another page keeps the current page", () => {
		const pages = [page("a"), page("b"), page("c")];
		expect(removePage(pages, 1, "c")).toBe("c");
		expect(ids(pages)).toEqual(["a", "c"]);
	});

	it("K24 deleting the current page gives the page before it", () => {
		const pages = [page("a"), page("b"), page("c")];
		expect(removePage(pages, 2, "c")).toBe("b");
		expect(ids(pages)).toEqual(["a", "b"]);
	});

	it("K24 deleting the first page when it is current gives the new first page", () => {
		const pages = [page("a"), page("b")];
		expect(removePage(pages, 0, "a")).toBe("b");
		expect(ids(pages)).toEqual(["b"]);
	});

	it("K24 the last remaining page cannot be deleted", () => {
		const pages = [page("a")];
		expect(removePage(pages, 0, "a")).toBeNull();
		expect(ids(pages)).toEqual(["a"]);
	});

	it("K24 deleting a page that does not exist does nothing", () => {
		const pages = [page("a"), page("b")];
		expect(removePage(pages, 5, "a")).toBeNull();
		expect(ids(pages)).toEqual(["a", "b"]);
	});
});

describe("K24 reorder", () => {
	it("K24 a page moves to a slot counted among the other pages", () => {
		const pages = [page("a"), page("b"), page("c"), page("d")];
		expect(movePage(pages, "d", 0)).toBe(true);
		expect(ids(pages)).toEqual(["d", "a", "b", "c"]);
		expect(movePage(pages, "d", 2)).toBe(true);
		expect(ids(pages)).toEqual(["a", "b", "d", "c"]);
		expect(movePage(pages, "a", 3)).toBe(true);
		expect(ids(pages)).toEqual(["b", "d", "c", "a"]);
	});

	it("K24 moving a page to where it already is changes nothing", () => {
		const pages = [page("a"), page("b"), page("c")];
		expect(movePage(pages, "b", 1)).toBe(false);
		expect(ids(pages)).toEqual(["a", "b", "c"]);
	});

	it("K24 a slot past the end puts the page last; an unknown id does nothing", () => {
		const pages = [page("a"), page("b"), page("c")];
		expect(movePage(pages, "a", 99)).toBe(true);
		expect(ids(pages)).toEqual(["b", "c", "a"]);
		expect(movePage(pages, "zz", 0)).toBe(false);
		expect(ids(pages)).toEqual(["b", "c", "a"]);
	});

	it("K24 a moved page takes its own section start with it (the section belongs to the page)", () => {
		const pages = [page("a"), page("b", { section: "B" }), page("c")];
		movePage(pages, "b", 2);
		expect(pages.map((p) => p.section)).toEqual([undefined, undefined, "B"]);
	});

	it("K24 the drop slot is the number of other pages whose middle is above the pointer", () => {
		expect(dropSlot([10, 30, 50], 5)).toBe(0);
		expect(dropSlot([10, 30, 50], 10)).toBe(0);
		expect(dropSlot([10, 30, 50], 11)).toBe(1);
		expect(dropSlot([10, 30, 50], 40)).toBe(2);
		expect(dropSlot([10, 30, 50], 500)).toBe(3);
		expect(dropSlot([], 5)).toBe(0);
	});
});

describe("K24 section rows", () => {
	it("K24 a section bar comes before the page it starts, numbered from 1", () => {
		const pages = [page("a"), page("b", { section: "Part B" }), page("c"), page("d", { section: "Part C" })];
		const rows = pageRows(pages);
		expect(rows.map((r) => (r.kind === "section" ? `#${r.name}` : r.page.id))).toEqual(["a", "#Part B", "b", "c", "#Part C", "d"]);
		const second = rows[1];
		expect(second).toMatchObject({ kind: "section", name: "Part B", index: 1 });
		expect(rows[2]).toMatchObject({ kind: "page", index: 1 });
	});

	it("K24 pages before the first section have no bar; an empty or missing section name makes none", () => {
		expect(pageRows([page("a"), page("b", { section: "" }), page("c")]).map((r) => r.kind)).toEqual(["page", "page", "page"]);
	});

	it("K24 a deck with no sections is just its pages in order", () => {
		const rows = pageRows([page("a"), page("b")]);
		expect(rows.map((r) => r.kind)).toEqual(["page", "page"]);
	});
});
