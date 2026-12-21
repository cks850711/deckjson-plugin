// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, ids, jsonFile, merge, open, other, text } from "./merge-helpers";

cleanUp();

const REFUSED = ["內容太大，沒有套用", "層次太深，沒有套用", "元素太多，沒有套用"];
const told = (m: string | undefined): boolean => REFUSED.some((r) => m === `合併失敗：${r}`);

describe("K39 a merged file is outside content: it is read, never run", () => {
	it("K39 a link to a script is taken off the merged elements and the runs, a web link and (S06, as PowerPoint) a file link stay", async () => {
		const h = await open();
		const page = {
			id: "x",
			elements: [
				text("a", { link: { url: "javascript:alert(1)" } }),
				text("b", { link: { url: "https://example.com/ok" } }),
				text("c", { paras: [{ runs: [{ text: "hi", link: { url: "  java\tscript:alert(2)" } }] }] }),
				text("d", { link: { url: "file:///etc/passwd" } }),
			],
		};
		await merge(h, jsonFile(other({ pages: [page] })));
		const text0 = JSON.stringify(h.ed.deck.pages[1]);
		expect(text0).not.toContain("javascript");
		expect(text0).not.toContain("script:");
		expect(text0).toContain("https://example.com/ok");
		expect(text0).toContain("file:///etc/passwd");
		expect(h.notices).toEqual(["已於本頁後附加 1 頁"]);
	});

	it("K39 markup in a name or in text stays text, nothing of it is built into the page", async () => {
		const h = await open();
		const evil = '<img src=x onerror="window.__ran=1"><script>window.__ran=2</script>';
		await merge(h, jsonFile(other({ pages: [{ id: "x", name: evil, notes: evil, elements: [text("a", { paras: [{ runs: [{ text: evil }] }] })] }] })));
		expect(h.root.querySelector("img[onerror]")).toBeNull();
		expect(document.querySelector("script")).toBeNull();
		expect((window as unknown as Record<string, unknown>).__ran).toBeUndefined();
		expect(h.ed.deck.pages[1]?.name).toBe(evil);
	});

	it("K39 an element id that could break a selector is replaced by the rule every opened deck follows", async () => {
		const h = await open();
		await merge(h, jsonFile(other({ pages: [{ id: "x", elements: [text('a"]<b>')] }] })));
		const id = h.ed.deck.pages[1]?.elements[0]?.id ?? "";
		expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it("K39 names such as constructor and __proto__ in the file do not reach the deck's own objects", async () => {
		const h = await open();
		const raw = '{"format":"deckjson","version":1,"pages":[{"id":"x","__proto__":{"polluted":1},"constructor":{"x":1},"elements":[]}]}';
		await merge(h, jsonFile(raw));
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
		expect(ids(h)).toHaveLength(4);
	});

	it("K39 a file nested too deeply is refused and the deck stays", async () => {
		const h = await open();
		let v: unknown = { x: 1 };
		for (let i = 0; i < 300; i++) v = { a: v };
		await merge(h, jsonFile(other({ pages: [{ id: "x", elements: [], deep: v }] })));
		expect(told(h.notices[0])).toBe(true);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K39 a page with more elements than a paste may bring is refused and the deck stays", async () => {
		const h = await open();
		const many = Array.from({ length: 1001 }, (_, i) => ({ id: `e${String(i)}`, type: "shape", shape: "rect", x: 0, y: 0, w: 5, h: 5 }));
		await merge(h, jsonFile(other({ pages: [{ id: "x", elements: many }] })));
		expect(told(h.notices[0])).toBe(true);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
	});

	it("K39 a file bigger than a deck can sensibly be is refused before it is read", async () => {
		const h = await open();
		const file = jsonFile(other());
		Object.defineProperty(file, "size", { value: 300 * 1024 * 1024 });
		let read = false;
		Object.defineProperty(file, "arrayBuffer", { value: () => ((read = true), Promise.resolve(new ArrayBuffer(0))) });
		await merge(h, file);
		expect(read).toBe(false);
		expect(told(h.notices[0])).toBe(true);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
	});

	it("K39 a page that is not an object is refused with the number of the page", async () => {
		const h = await open();
		await merge(h, jsonFile({ format: "deckjson", version: 1, pages: [{ id: "x", elements: [] }, 5] }));
		expect(h.notices).toEqual(["合併失敗：第 2 頁不是物件"]);
		expect(ids(h)).toEqual(["p1", "p2", "p3"]);
	});
});
