// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { BIG, applyPanel, area, cleanUp, click, edit, elementsOf, json, open, openPage, openPanel, page, pressRole, role, select, text0, typeIn, undo, wait, type Harness } from "./json-helpers";

cleanUp();

const ZH = "本頁 JSON 解析失敗：";
const SMALL = '{"elements":[{"id":"n1","type":"shape","shape":"rect","x":10,"y":20,"w":50,"h":60}]}';

async function writeAndApply(h: Harness, value: string): Promise<void> {
	await openPanel(h);
	typeIn(h, value);
	await applyPanel(h);
}
const canUndo = (h: Harness): boolean => h.ed.history.canUndo();

describe("K38 applying the page JSON changes the page", () => {
	it("K38 a changed text is written to the page, the text is read again and one undo brings the old page back", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, '"Hello JSON"', '"Edited by JSON"');
		await applyPanel(h);
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("Edited by JSON");
		expect(text0(h)).toContain("Edited by JSON");
		await undo(h);
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("Hello JSON");
		expect(text0(h)).toContain("Hello JSON");
		expect(text0(h)).not.toContain("Edited by JSON");
		expect(h.ed.history.canUndo()).toBe(false);
	});

	it("K38 two applies are two undo steps", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, "Hello JSON", "One");
		await applyPanel(h);
		edit(h, "One", "Two");
		await applyPanel(h);
		await undo(h);
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("One");
		await undo(h);
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("Hello JSON");
	});

	it("K38 applying clears the selection", async () => {
		const h = await open();
		await select(h, "t1");
		await openPanel(h);
		edit(h, '"x": 100', '"x": 300');
		await applyPanel(h);
		expect(h.ed.selIds).toEqual([]);
		expect((elementsOf(h, 0)[0] as { x: number }).x).toBe(300);
	});

	it("K38 keys the text does not have keep the page's own values (notes, section, background colour, name)", async () => {
		const h = await open();
		await openPage(h, 1);
		await writeAndApply(h, '{"elements":[]}');
		expect(page(h, 1)).toMatchObject({ id: "p2", name: "second", bg: "FFF3BF", notes: "second notes", section: "Sec 2" });
		expect(elementsOf(h, 1)).toHaveLength(0);
	});

	it("K38 a bare list of elements is taken, and a small element gets its defaults", async () => {
		const h = await open();
		await openPage(h, 2);
		await writeAndApply(h, '[{"id":"z1","type":"shape","shape":"ellipse","x":5,"y":6,"w":70,"h":80}]');
		expect(elementsOf(h, 2)).toHaveLength(1);
		expect(elementsOf(h, 2)[0]).toMatchObject({ id: "z1", x: 5, y: 6, rot: 0 });
	});

	it("K38 the name, colour, notes and section can be changed, and null clears the background picture", async () => {
		const h = await open();
		await writeAndApply(h, '{"name":"renamed","bg":"ABCDEF","notes":"hi","section":"New","bgImage":null,"elements":[]}');
		expect(page(h, 0)).toMatchObject({ name: "renamed", bg: "ABCDEF", notes: "hi", section: "New" });
		expect(page(h, 0).bgImage).toBeUndefined();
	});

	it("K38 pictures keep their bytes when the text is applied as it is", async () => {
		const h = await open();
		await openPanel(h);
		await applyPanel(h);
		expect((elementsOf(h, 0)[3] as { dataUrl: string }).dataUrl).toBe(BIG);
		expect((elementsOf(h, 0)[4] as { dataUrl: string }).dataUrl).toBe(BIG);
	});

	it("K38 a picture's hidden form is turned back, and its size is taken from the same picture when left out", async () => {
		const h = await open();
		await openPanel(h);
		const hidden = (json(h).elements as { dataUrl?: string }[])[3]?.dataUrl;
		await writeAndApply(h, JSON.stringify({ elements: [{ id: "n", type: "image", x: 1, y: 2, w: 30, h: 30, dataUrl: hidden }] }));
		expect(elementsOf(h, 0)[0]).toMatchObject({ dataUrl: BIG, natW: 400, natH: 200 });
	});

	it("K38 a page id that another page has is not taken, so the pages keep different ids", async () => {
		const h = await open();
		await writeAndApply(h, '{"id":"p2","elements":[]}');
		expect(h.ed.deck.pages.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.pageId).toBe("p1");
		expect(h.notices).toEqual([]);
	});

	it("K38 an id nobody has is taken and the page stays the open one", async () => {
		const h = await open();
		await openPage(h, 1);
		await writeAndApply(h, '{"id":"p2x","elements":[]}');
		expect(h.ed.pageId).toBe("p2x");
		expect(h.ed.page().name).toBe("second");
	});

	it("K38 an element id like the master's is renamed by the normal rules, not left twice", async () => {
		const h = await open();
		await writeAndApply(h, '{"elements":[{"id":"mt1","type":"shape","shape":"rect","x":1,"y":1,"w":5,"h":5}]}');
		expect((elementsOf(h, 0)[0] as { id: string }).id).not.toBe("mt1");
	});

	it("K38 while the master is edited only the master's elements change", async () => {
		const h = await open();
		click(role(h.root, "master-item"));
		await wait();
		await openPanel(h);
		typeIn(h, '{"elements":[{"id":"mx","type":"shape","shape":"rect","x":30,"y":40,"w":50,"h":50}]}');
		await applyPanel(h);
		expect(h.ed.deck.master?.elements.map((e) => e.id)).toEqual(["mx"]);
		expect(elementsOf(h, 0)).toHaveLength(5);
		expect(h.ed.masterEdit).toBe(true);
		await undo(h);
		expect(h.ed.deck.master?.elements.map((e) => e.id)).toEqual(["mt1"]);
	});
});

describe("K38 text that is wrong is not applied, and the reason is told", () => {
	async function fails(h: Harness, value: string): Promise<string> {
		const before = JSON.stringify(h.ed.deck);
		await writeAndApply(h, value);
		expect(JSON.stringify(h.ed.deck)).toBe(before);
		expect(canUndo(h)).toBe(false);
		expect(area(h).value).toBe(value);
		return h.notices[h.notices.length - 1] ?? "";
	}

	it("K38 a text that stops in the middle gives the engine's reason", async () => {
		expect(await fails(await open(), '{"elements":')).toMatch(new RegExp(`^${ZH}`));
	});

	it("K38 a number, null and a string are not a page, an object without a list of elements is refused", async () => {
		const h = await open();
		for (const v of ["5", "null", '"text"']) expect(await fails(h, v)).toBe(`${ZH}不是有效的頁面 JSON`);
		for (const v of ["{}", '{"elements":{}}']) expect(await fails(h, v)).toBe(`${ZH}頁面 JSON 缺 elements`);
	});

	it("K38 an element that is not an object is named by its place, in the editor's own words and not the engine's", async () => {
		const h = await open();
		for (const bad of ["5", "null", '"x"']) {
			const m = await fails(h, `{"elements":[{"id":"a","type":"shape","x":1,"y":1},${bad}]}`);
			expect(m).toBe(`${ZH}第 2 個元素不是物件`);
			expect(m).not.toMatch(/TypeError|Cannot read|undefined/);
		}
	});

	it("K38 an unknown picture placeholder and a background that is a file name say so", async () => {
		const h = await open();
		expect(await fails(h, '{"elements":[{"id":"q","type":"image","x":1,"y":2,"w":30,"h":30,"dataUrl":"@asset:zzzz (1KB)"}]}')).toBe(`${ZH}圖片佔位 @asset:zzzz 在目前簡報找不到來源位元組`);
		expect(await fails(h, '{"elements":[],"bgImage":"abc1234567890123.png"}')).toBe(`${ZH}頁面 p1 的 bgImage 是資產引用「abc1234567890123.png」，但這份 JSON 不在容器裡。`);
	});

	it("K38 a table without its grid is refused with the element's name", async () => {
		expect(await fails(await open(), '{"elements":[{"id":"bad","type":"table","x":0,"y":0}]}')).toBe(`${ZH}表格 bad 缺 colW/rowH/cells`);
	});

	it("K38 after a failure the text can be corrected and applied, and two failures tell two reasons in order", async () => {
		const h = await open();
		await openPage(h, 2);
		await openPanel(h);
		typeIn(h, "5");
		await applyPanel(h);
		typeIn(h, "{}");
		await applyPanel(h);
		expect(h.notices).toEqual([`${ZH}不是有效的頁面 JSON`, `${ZH}頁面 JSON 缺 elements`]);
		typeIn(h, SMALL);
		await applyPanel(h);
		expect(elementsOf(h, 2).map((e) => e.id)).toEqual(["n1"]);
		expect(canUndo(h)).toBe(true);
	});

	it("K38 a failure while the master is edited changes nothing and uses the same words", async () => {
		const h = await open();
		click(role(h.root, "master-item"));
		await wait();
		expect(await fails(h, "5")).toBe(`${ZH}不是有效的頁面 JSON`);
	});

	it("K38 the English interface tells the reason in English", async () => {
		const h = await open({ lang: "en" });
		await writeAndApply(h, "5");
		expect(h.notices[0]).toBe("Slide JSON parse error: Not a valid slide JSON");
	});
});

describe("K38 the text that was typed belongs to the page it was read from", () => {
	it("K38 typed text applied after the page was changed goes to the page it came from, and the open page is untouched", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, '"Hello JSON"', '"typed on page one"');
		await openPage(h, 1);
		const second = JSON.stringify(h.ed.deck.pages[1]);
		await applyPanel(h);
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("typed on page one");
		expect(JSON.stringify(h.ed.deck.pages[1])).toBe(second);
		expect(h.ed.deck.pages.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
		expect(h.ed.pageId).toBe("p2");
	});

	it("K38 if that page has been deleted since, nothing is applied and the person is told", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, '"Hello JSON"', '"typed"');
		await openPage(h, 1);
		h.ed.deck.pages.splice(0, 1);
		await applyPanel(h);
		expect(h.notices).toHaveLength(1);
		expect(h.notices[0]).toMatch(/^本頁 JSON 解析失敗：/);
		expect(canUndo(h)).toBe(false);
	});

	it("K38 after the refresh button the text belongs to the open page again", async () => {
		const h = await open();
		await openPanel(h);
		edit(h, '"Hello JSON"', '"typed on page one"');
		await openPage(h, 1);
		await pressRole(h, "page-json-refresh");
		edit(h, '"Second page"', '"typed on page two"');
		await applyPanel(h);
		expect(JSON.stringify(elementsOf(h, 1)[0])).toContain("typed on page two");
		expect(JSON.stringify(elementsOf(h, 0)[0])).toContain("Hello JSON");
	});
});

describe("K38 what is applied is outside content and is not trusted (S04)", () => {
	const el = (extra: object) => JSON.stringify({ elements: [{ id: "x", type: "text", x: 1, y: 1, w: 100, h: 40, ...extra }] });

	it("K38 a link to a script is taken off, a web link and (S06, as PowerPoint) a file link stay, the text stays", async () => {
		const h = await open();
		await writeAndApply(h, el({ paras: [{ runs: [{ text: "bad", link: { url: "javascript:alert(1)" } }, { text: "good", link: { url: "https://a.example/" } }] }], link: { url: "file:///etc/passwd" } }));
		const x = elementsOf(h, 0)[0] as { link?: unknown; paras: { runs: { text: string; link?: { url: string } }[] }[] };
		expect(x.link).toEqual({ url: "file:///etc/passwd" });
		expect(x.paras[0]?.runs[0]).toMatchObject({ text: "bad" });
		expect(x.paras[0]?.runs[0]?.link).toBeUndefined();
		expect(x.paras[0]?.runs[1]?.link?.url).toBe("https://a.example/");
	});

	it("K38 links in table cells are cleaned too", async () => {
		const h = await open();
		await writeAndApply(h, el({ type: "table", colW: [50], rowH: [20], cells: [[{ text: "c", runs: [{ text: "c", link: { url: "vbscript:x" } }] }]] }));
		const t = elementsOf(h, 0)[0] as { cells: { runs: { link?: unknown }[] }[][] };
		expect(t.cells[0]?.[0]?.runs[0]?.link).toBeUndefined();
	});

	it("K38 text that looks like markup or code is only text: nothing runs and nothing is added to the page", async () => {
		const h = await open();
		const g = globalThis as { __ran?: boolean };
		await writeAndApply(h, el({ paras: [{ runs: [{ text: '<img src=x onerror="globalThis.__ran=true"><script>globalThis.__ran=true</script>' }] }] }));
		await wait();
		expect(g.__ran).toBeUndefined();
		expect(h.root.querySelector("script")).toBeNull();
		expect(h.root.querySelector("img[onerror]")).toBeNull();
	});

	it("K38 a key called __proto__ does not reach Object.prototype", async () => {
		const h = await open();
		await writeAndApply(h, '{"__proto__":{"polluted":true},"elements":[{"id":"x","type":"shape","shape":"rect","x":1,"y":1,"w":5,"h":5,"__proto__":{"polluted":true}}]}');
		expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
	});

	it("K38 text over the size limit, nested too deep or with too many elements is refused and the deck stays", async () => {
		const h = await open();
		const before = JSON.stringify(h.ed.deck);
		await openPanel(h);
		typeIn(h, `[${" ".repeat(64_000_001)}]`);
		await applyPanel(h);
		typeIn(h, el({ deep: JSON.parse(`${"[".repeat(60)}${"]".repeat(60)}`) as unknown }));
		await applyPanel(h);
		typeIn(h, `{"elements":[${new Array(1001).fill('{"id":"a","type":"shape","x":1,"y":1}').join(",")}]}`);
		await applyPanel(h);
		expect(h.notices).toHaveLength(3);
		expect(JSON.stringify(h.ed.deck)).toBe(before);
		expect(canUndo(h)).toBe(false);
	});
});

describe("K38 the copy buttons", () => {
	it("K38 the plain one copies the text as shown, the other copies the page with the picture bytes", async () => {
		const h = await open();
		await openPanel(h);
		await pressRole(h, "page-json-copy");
		expect(h.copied[0]).toBe(text0(h));
		expect(h.copied[0]).not.toContain("QUJD");
		await pressRole(h, "page-json-copy-raw");
		expect(h.copied[1]).toContain(BIG);
		expect(JSON.parse(h.copied[1] ?? "")).toMatchObject({ id: "p1" });
	});

	it("K38 the raw copy is of the master's elements while the master is edited", async () => {
		const h = await open();
		click(role(h.root, "master-item"));
		await wait();
		await openPanel(h);
		await pressRole(h, "page-json-copy-raw");
		expect(JSON.parse(h.copied[0] ?? "")).toEqual({ elements: [expect.objectContaining({ id: "mt1" })] });
	});
});
