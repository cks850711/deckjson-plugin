// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { dbl } from "./format-helpers";
import { apply, area, cleanUp, click, confirm, GEO, importMap, isOpen, mapFile, mapList, mapsOf, open, openChart, optionOf, role, tab, typeText, type JsonHarness, type Rec } from "./chart-json-helpers";

cleanUp();

const CAT = (h: JsonHarness, from: string, to: string): string => area(h).value.replace(from, to);
const onJson = async (id = "c1", o: { maps?: boolean } = {}): Promise<JsonHarness> => {
	const h = await open(o);
	await openChart(h, id);
	tab(h, "json");
	return h;
};
const WRONG = '{"series":';

describe("C01 the option JSON page reads the option and the two buttons write it", () => {
	it("C01 the page shows the option indented with one space and the Apply button can be used", async () => {
		const h = await onJson();
		expect(area(h).value).toBe(JSON.stringify(optionOf(h, "c1"), null, 1));
		const ap = role<HTMLButtonElement>(h.root, "chart-apply") as HTMLButtonElement;
		expect(ap.disabled).toBe(false);
		expect(ap.title).toBe("寫入並重繪，面板留著繼續改");
		tab(h, "vis");
		expect(ap.disabled).toBe(true);
		expect(ap.title).toBe("視覺編輯的改動已即時反映在畫布上，不需要按套用");
	});

	it("C01 Apply writes a changed value and leaves the window, the page and the typed text alone", async () => {
		const h = await onJson();
		const text = CAT(h, '"a"', '"alpha"');
		typeText(h, text);
		await apply(h);
		expect((optionOf(h, "c1").xAxis as Rec).data).toEqual(["alpha", "b", "c"]);
		expect(isOpen(h)).toBe(true);
		expect(role(h.root, "chart-tab", ["data-tab", "json"])?.dataset.on).toBe("true");
		expect(area(h).value).toBe(text);
		expect(h.notices).toEqual([]);
	});

	it("C01 Apply is one undo step; two applies are two", async () => {
		const h = await onJson();
		const first = structuredClone(optionOf(h, "c1"));
		typeText(h, CAT(h, '"a"', '"alpha"'));
		await apply(h);
		typeText(h, CAT(h, '"alpha"', '"again"'));
		await apply(h);
		h.ed.undo();
		await h.ed.render();
		expect((optionOf(h, "c1").xAxis as Rec).data).toEqual(["alpha", "b", "c"]);
		h.ed.undo();
		await h.ed.render();
		expect(optionOf(h, "c1")).toEqual(first);
	});

	it("C01 OK writes and closes; on the visual page it only closes", async () => {
		const h = await onJson();
		typeText(h, CAT(h, '"a"', '"alpha"'));
		await confirm(h);
		expect((optionOf(h, "c1").xAxis as Rec).data).toEqual(["alpha", "b", "c"]);
		expect(isOpen(h)).toBe(false);
		await openChart(h, "c1");
		const before = structuredClone(optionOf(h, "c1"));
		await confirm(h);
		expect(isOpen(h)).toBe(false);
		expect(optionOf(h, "c1")).toEqual(before);
	});

	it("C01 a double-click on a chart opens the window on the visual page", async () => {
		const h = await open();
		await dbl(h.root, "c1");
		expect(isOpen(h)).toBe(true);
		expect(role(h.root, "chart-target")?.textContent).toBe("圖表：c1");
		expect(role(h.root, "chart-tab", ["data-tab", "vis"])?.dataset.on).toBe("true");
	});

	it("C01 choosing another page in the page list closes the window at once, without waiting for the draw", async () => {
		const h = await onJson();
		const item = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="page-item"]'))[1];
		click(item ?? null);
		expect(isOpen(h)).toBe(false);
	});

	it("C01 the page reads the option again when it is opened again, and drops what was typed", async () => {
		const h = await onJson();
		const text = area(h).value;
		typeText(h, CAT(h, '"a"', '"x"'));
		tab(h, "vis");
		tab(h, "json");
		expect(area(h).value).toBe(text);
		typeText(h, CAT(h, '"a"', '"x"'));
		click(role(h.root, "chart-close"));
		await openChart(h, "c1");
		tab(h, "json");
		expect(area(h).value).toBe(text);
	});

	it("C01 a change made on the visual page shows on the JSON page", async () => {
		const h = await open();
		await openChart(h, "c2");
		const box = Array.from(h.root.querySelectorAll<HTMLInputElement>('[data-role="chart-field"]')).find((n) => n.dataset.key === "圖例|check|顯示");
		(box as HTMLInputElement).checked = false;
		box?.dispatchEvent(new Event("change", { bubbles: true }));
		await h.ed.render();
		tab(h, "json");
		expect((JSON.parse(area(h).value) as { legend: Rec }).legend.show).toBe(false);
	});

	it("C01 what a series added in the JSON shows on the visual page", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify({ xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", name: "One", data: [1] }, { type: "bar", name: "Two", data: [2] }] }));
		await apply(h);
		tab(h, "vis");
		const keys = Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="chart-field"]')).map((n) => n.dataset.key ?? "");
		expect(keys.some((k) => k.includes("Two"))).toBe(true);
	});

	it("C01 a hand-written setting is written as it is", async () => {
		const h = await onJson();
		typeText(h, '{"tooltip":{"trigger":"axis","extra":[1,2]},"series":[]}');
		await apply(h);
		expect(optionOf(h, "c1")).toEqual({ tooltip: { trigger: "axis", extra: [1, 2] }, series: [] });
	});

	it("C01 the window writes to the chart it was opened for after another element was selected", async () => {
		const h = await onJson();
		h.ed.setSelection(["c2"]);
		const c2 = structuredClone(optionOf(h, "c2"));
		typeText(h, CAT(h, '"a"', '"alpha"'));
		await apply(h);
		expect((optionOf(h, "c1").xAxis as Rec).data).toEqual(["alpha", "b", "c"]);
		expect(optionOf(h, "c2")).toEqual(c2);
	});

	it("C01 a chart that was set to export natively loses the flag when the written option cannot", async () => {
		const h = await open();
		await openChart(h, "n1");
		tab(h, "json");
		expect((h.ed.elements().find((e) => e.id === "n1") as unknown as { native?: boolean }).native).toBe(true);
		typeText(h, '{"series":[{"type":"sankey"}]}');
		await apply(h);
		expect((h.ed.elements().find((e) => e.id === "n1") as unknown as { native?: boolean }).native).toBeUndefined();
	});
});

describe("C01 what is not an option is not written", () => {
	const refused = async (text: string): Promise<JsonHarness> => {
		const h = await onJson();
		const before = structuredClone(optionOf(h, "c1"));
		typeText(h, text);
		await apply(h);
		expect(optionOf(h, "c1")).toEqual(before);
		expect(isOpen(h)).toBe(true);
		expect(area(h).value).toBe(text);
		expect(h.notices.length).toBe(1);
		h.ed.undo();
		await h.ed.render();
		expect(optionOf(h, "c1")).toEqual(before);
		return h;
	};

	it("C01 a JSON that stops in the middle: the reason is told, nothing is written, no undo step", async () => {
		const h = await refused(WRONG);
		expect(h.notices[0]).toMatch(/^option JSON 解析失敗：/);
	});

	it("C01 JSON that is not an object is refused and said in this editor's own words: 5, [], null, a string", async () => {
		for (const text of ["5", "[]", "null", '"x"']) {
			const h = await refused(text);
			expect(h.notices[0], text).toBe("option JSON 解析失敗：option 要是物件，例如 {\"series\": [ … ]}");
		}
	});

	it("C01 a series that is not a list or an object is refused, and the engine's English is not shown", async () => {
		const h = await refused('{"series":5}');
		expect(h.notices[0]).toBe("option JSON 解析失敗：series 要是清單或物件，清單裡的每一項也要是物件");
		expect(h.notices[0]).not.toMatch(/Cannot read|is not iterable/);
	});

	it("C01 a text over the limit or nested too deeply is refused", async () => {
		const h = await refused(`{"series":[],"x":${"[".repeat(60)}${"]".repeat(60)}}`);
		expect(h.notices[0]).toBe("option JSON 解析失敗：層次太深，沒有套用");
		const h2 = await refused(`{"x":"${"a".repeat(8_000_001)}"}`);
		expect(h2.notices[0]).toBe("option JSON 解析失敗：內容太大，沒有套用");
	});

	it("C01 confirming a wrong JSON tells and leaves the window open; the text can then be corrected and confirmed", async () => {
		const h = await onJson();
		typeText(h, WRONG);
		await confirm(h);
		expect(isOpen(h)).toBe(true);
		expect(h.notices.length).toBe(1);
		typeText(h, '{"series":[{"type":"bar","data":[1]}]}');
		await confirm(h);
		expect(isOpen(h)).toBe(false);
		expect(optionOf(h, "c1")).toEqual({ series: [{ type: "bar", data: [1] }] });
	});

	it("C01 the cross after a failure closes without writing", async () => {
		const h = await onJson();
		const before = structuredClone(optionOf(h, "c1"));
		typeText(h, WRONG);
		await apply(h);
		click(role(h.root, "chart-close"));
		expect(isOpen(h)).toBe(false);
		expect(optionOf(h, "c1")).toEqual(before);
	});

	it("C01 markup and script-looking strings are written as the strings they are and nothing in the page runs", async () => {
		const h = await onJson();
		const text = '{"title":{"text":"<img src=x onerror=alert(1)>","link":"javascript:alert(1)"},"tooltip":{"renderMode":"html","formatter":"function(p){ return p }"},"series":[]}';
		typeText(h, text);
		await apply(h);
		const op = optionOf(h, "c1");
		expect(typeof (op.tooltip as Rec).formatter).toBe("string");
		expect((op.title as Rec).text).toBe("<img src=x onerror=alert(1)>");
		expect(h.root.querySelector("img[src='x']")).toBeNull();
	});
});

describe("C01 what is told when an option is written", () => {
	it("C01 a colour without the hash gets one and the count is told", async () => {
		const h = await onJson();
		typeText(h, CAT(h, "#4D9DE0", "4D9DE0"));
		await apply(h);
		expect(JSON.stringify(optionOf(h, "c1"))).toContain('"#4D9DE0"');
		expect(h.notices).toEqual(["已自動補上 # 的圖表顏色：1 處。\n（chart.option 是原生 ECharts 規格，顏色必須帶 #；deck 其餘欄位相反，一律裸碼。）"]);
	});

	it("C01 a colour that cannot be read is kept and listed", async () => {
		const h = await onJson();
		typeText(h, CAT(h, "#4D9DE0", "zzz"));
		await apply(h);
		expect(JSON.stringify(optionOf(h, "c1"))).toContain('"zzz"');
		expect(h.notices[0]).toBe("以下圖表顏色無法辨識，已原樣保留——畫布上該處可能不顯示，或沿用前一個元素的顏色：\ncolor: zzz");
	});

	it("C01 a map without data and a region without a name are told in one message with a blank line between", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify({ series: [{ type: "map", map: "nope" }, { type: "map", map: "demo", data: [{ name: "East", value: 1 }] }] }));
		await apply(h);
		expect(h.notices).toEqual([
			"以下地圖沒有幾何資料，圖表會是空白：nope\n請在圖表的「option JSON」分頁按「匯入地圖 GeoJSON」補上，名稱要與 series.map 相同。\n\n以下地圖區域名稱在 GeoJSON 內找不到，該區會維持底色：\nEast\n（名稱要與 GeoJSON 的 properties.name 逐字相同。）",
		]);
	});

	it("C01 a clean option and a map the deck has give no message; the same text applied twice tells twice", async () => {
		const h = await onJson();
		typeText(h, JSON.stringify({ series: [{ type: "map", map: "demo", data: [{ name: "North", value: 2 }] }] }));
		await apply(h);
		expect(h.notices).toEqual([]);
		const h2 = await onJson();
		typeText(h2, CAT(h2, "#4D9DE0", "4D9DE0"));
		await apply(h2);
		await apply(h2);
		expect(h2.notices.length).toBe(2);
	});

	it("C01 confirming with a colour without the hash tells and still closes", async () => {
		const h = await onJson();
		typeText(h, CAT(h, "#4D9DE0", "4D9DE0"));
		await confirm(h);
		expect(h.notices.length).toBe(1);
		expect(isOpen(h)).toBe(false);
	});
});

describe("C01 the list of maps and importing one", () => {
	it("C01 the list names the maps with their sizes, and a deck without maps says so", async () => {
		const h = await onJson();
		const kb = Math.round(JSON.stringify(GEO).length / 1024);
		expect(mapList(h)).toBe(`已有地圖：demo（${String(kb)}KB）、tiny（${String(kb)}KB）`);
		const none = await onJson("c1", { maps: false });
		expect(mapList(none)).toBe("尚無地圖資料");
	});

	it("C01 a file that is not GeoJSON is told and the deck is not changed; cancelling the chooser changes nothing", async () => {
		const h = await onJson();
		await importMap(h, mapFile({ hello: 1 }), "Alpha");
		expect(h.notices[0]).toMatch(/^GeoJSON 載入失敗：不是 GeoJSON：/);
		expect(Object.keys(mapsOf(h))).toEqual(["demo", "tiny"]);
		expect(h.prompts).toEqual([]);
		await importMap(h, null, "Alpha");
		expect(h.notices.length).toBe(1);
		expect(Object.keys(mapsOf(h))).toEqual(["demo", "tiny"]);
	});

	it("C01 a text that is not JSON is told with the engine's reason", async () => {
		const h = await onJson();
		await importMap(h, new File(["{"], "bad.json"), "Alpha");
		expect(h.notices[0]).toMatch(/^GeoJSON 載入失敗：/);
		expect(Object.keys(mapsOf(h)).length).toBe(2);
	});

	it("C01 the name question has the file name without the extension as its default; cancelling or a blank name does nothing and tells nothing", async () => {
		const h = await onJson();
		await importMap(h, mapFile(GEO, "city.geojson"), null);
		await importMap(h, mapFile(GEO, "city.geojson"), "   ");
		expect(h.prompts).toEqual([
			{ message: "地圖名稱（series.map 要填的就是這個字串）：", def: "city" },
			{ message: "地圖名稱（series.map 要填的就是這個字串）：", def: "city" },
		]);
		expect(h.notices).toEqual([]);
		expect(Object.keys(mapsOf(h)).length).toBe(2);
	});

	it("C01 a name loads the map: trimmed, cut at 40 characters, the list grows, the size is told and the window stays", async () => {
		const h = await onJson();
		await importMap(h, mapFile(GEO), "  Alpha  ");
		expect(Object.keys(mapsOf(h))).toEqual(["demo", "tiny", "Alpha"]);
		expect(mapList(h)).toMatch(/Alpha（\d+KB）$/);
		const kb = Math.round(JSON.stringify(GEO).length / 1024);
		expect(h.notices).toEqual([`已載入地圖「Alpha」（${String(kb)}KB）。\n在 option 內寫 series:[{"type":"map","map":"Alpha", …}] 即可使用。\n地圖資料會存進這份簡報的 maps 欄位，換一台電腦開也在。`]);
		expect(isOpen(h)).toBe(true);
		await importMap(h, mapFile(GEO), "0123456789012345678901234567890123456789ABCDE");
		expect(Object.keys(mapsOf(h))).toContain("0123456789012345678901234567890123456789");
	});

	it("C01 a name that exists replaces that map; a deck without maps starts the list", async () => {
		const h = await onJson();
		const small = { type: "FeatureCollection", features: [] };
		await importMap(h, mapFile(small), "demo");
		expect(mapsOf(h).demo).toEqual(small);
		const none = await onJson("c1", { maps: false });
		await importMap(none, mapFile(GEO), "Alpha");
		expect(Object.keys(mapsOf(none))).toEqual(["Alpha"]);
		expect(mapList(none)).toMatch(/^已有地圖：Alpha/);
	});

	it("C01 undo takes the loaded map out of the deck again, and the list follows", async () => {
		const h = await onJson();
		await importMap(h, mapFile(GEO), "Alpha");
		h.ed.undo();
		await h.ed.render();
		expect(Object.keys(mapsOf(h))).toEqual(["demo", "tiny"]);
		expect(mapList(h)).toBe(`已有地圖：demo（${String(Math.round(JSON.stringify(GEO).length / 1024))}KB）、tiny（${String(Math.round(JSON.stringify(GEO).length / 1024))}KB）`);
	});

	it("C01 a chart that uses the new map is written without the missing-map message", async () => {
		const h = await onJson();
		await importMap(h, mapFile(GEO), "Alpha");
		h.notices.length = 0;
		typeText(h, JSON.stringify({ series: [{ type: "map", map: "Alpha", data: [{ name: "North", value: 3 }] }] }));
		await apply(h);
		expect(h.notices).toEqual([]);
	});

	it("C01 a name that would be a prototype key is stored as an ordinary own key", async () => {
		const h = await onJson();
		await importMap(h, mapFile(GEO), "__proto__");
		expect(Object.getPrototypeOf(mapsOf(h))).toBe(Object.prototype);
		expect(({} as { type?: string }).type).toBeUndefined();
	});
});
