import { describe, expect, it } from "vitest";
import { PASTE_MAX_CHARS, PASTE_MAX_DEPTH, PASTE_MAX_ELEMENTS, readClipboard } from "../../src/core/model/clipboard";
import { isSafeUrl, stripUnsafeLinks } from "../../src/core/model/link-safety";
import type { PageElement } from "../../src/core/model/types";

// S04: the rules a paste applies to text from anywhere, without an editor.

const el = (extra: object = {}): string => JSON.stringify({ type: "shape", x: 1, y: 1, ...extra });

describe("S04 which addresses a link may have", () => {
	it.each(["https://a.example/x", "HTTP://a.example", "mailto:a@b.c", "tel:+1", "#top", ""])("S04 %j is safe", (url) => {
		expect(isSafeUrl(url)).toBe(true);
	});

	// S06 (authorized 2026-12-11): a relative or protocol-relative address points at a local file once exported.
	it.each(["docs/page.html", "//a.example/x"])("S04 %j is not safe (S06)", (url) => {
		expect(isSafeUrl(url)).toBe(false);
	});

	it.each(["javascript:x", "JAVASCRIPT:x", " \tjavascript:x", "java\r\nscript:x", "j a v a s c r i p t:x", "\u0000javascript:x", "\u0085javascript:x", "data:text/html,x", "vbscript:x", "file:///x", "blob:https://a/b", "ftp://a/b", "x-custom:y"])("S04 %j is not", (url) => {
		expect(isSafeUrl(url)).toBe(false);
	});
});

describe("S04 stripping links from normalized elements", () => {
	it("S04 only unsafe links go: the element's, its runs' and its cells' runs, and the count says how many", () => {
		const bad = { url: "javascript:x" };
		const good = { url: "https://a.example" };
		const els = [{ type: "text", link: bad, paras: [{ runs: [{ text: "a", link: bad }, { text: "b", link: good }, { text: "c" }] }] }, { type: "table", cells: [[{ runs: [{ text: "d", link: bad }] }, { text: "e" }]] }, { type: "shape", link: { slide: 3 } }] as unknown as PageElement[];
		expect(stripUnsafeLinks(els)).toBe(3);
		expect(JSON.stringify(els)).toBe(JSON.stringify([{ type: "text", paras: [{ runs: [{ text: "a" }, { text: "b", link: good }, { text: "c" }] }] }, { type: "table", cells: [[{ runs: [{ text: "d" }] }, { text: "e" }]] }, { type: "shape", link: { slide: 3 } }]));
	});

	it("S04 elements with odd shapes of paras, cells and links are left alone and throw nothing", () => {
		const els = [{ type: "text", link: 5, paras: "x" }, { type: "table", cells: [5, [null, "a", { runs: 7 }]] }, { type: "shape", paras: [null, { runs: [null, 1, { link: { url: 5 } }] }] }] as unknown as PageElement[];
		expect(stripUnsafeLinks(els)).toBe(0);
	});
});

describe("S04 how much a paste reads", () => {
	it("S04 text over the size limit is refused without being parsed, and one at it is read", () => {
		expect(readClipboard(`{"x":"${"a".repeat(PASTE_MAX_CHARS)}"}`)).toEqual({ kind: "refused", reason: "size" });
		expect(readClipboard("{" + " ".repeat(PASTE_MAX_CHARS - 2) + "}").kind).toBe("none");
	});

	it("S04 a list over the count limit is refused, at the limit it is read", () => {
		const list = (n: number): string => JSON.stringify({ elements: Array.from({ length: n }, () => ({ type: "shape", x: 1 })) });
		expect(readClipboard(list(PASTE_MAX_ELEMENTS + 1))).toEqual({ kind: "refused", reason: "count" });
		expect(readClipboard(list(PASTE_MAX_ELEMENTS)).kind).toBe("elements");
	});

	it("S04 nesting over the depth limit is refused, at the limit it is read", () => {
		// The elements list is level 1, the element level 2, `extra` and what it holds from level 3.
		const nest = (levels: number): string => `{"type":"shape","x":1,"extra":${"[".repeat(levels)}${"]".repeat(levels)}}`;
		const wrapped = (levels: number): string => `{"elements":[${nest(levels)}]}`;
		expect(readClipboard(wrapped(PASTE_MAX_DEPTH - 2)).kind).toBe("elements");
		expect(readClipboard(wrapped(PASTE_MAX_DEPTH - 1))).toEqual({ kind: "refused", reason: "depth" });
		expect(readClipboard(wrapped(200_000))).toEqual({ kind: "refused", reason: "depth" });
	});

	it("S04 text that is not elements is none whatever its size or depth, and a bare list is none", () => {
		expect(readClipboard("[".repeat(200_000) + "]".repeat(200_000)).kind).toBe("none");
		expect(readClipboard("hello").kind).toBe("none");
		expect(readClipboard(null).kind).toBe("none");
		expect(readClipboard(`{"pages":[1],"elements":[${el()}]}`).kind).toBe("none");
	});

	it("S04 limits that a real element stays well under", () => {
		expect(PASTE_MAX_DEPTH).toBeGreaterThanOrEqual(32);
		expect(PASTE_MAX_ELEMENTS).toBeGreaterThanOrEqual(500);
		expect(PASTE_MAX_CHARS).toBeGreaterThanOrEqual(32_000_000);
	});
});
