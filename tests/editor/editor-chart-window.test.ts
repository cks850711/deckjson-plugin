// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanUp, click, field, isOpen, keys, modal, open, openChart, optionOf, pickColor, role, settle, tickBox, type, type Harness, type Rec } from "./chart-helpers";

cleanUp();

const press = (h: Harness, key: string, opts: KeyboardEventInit = {}): boolean => h.ed.handleKey(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opts }));

describe("C02 the chart window opens and closes", () => {
	it("C02 the content tab of a chart has the edit button and the native tick, and the window starts closed", async () => {
		const h = await open();
		h.ed.setSelection(["c1"]);
		expect(role(h.root, "prop-tab", ["data-tab", "content"])?.textContent).toBe("圖表");
		click(role(h.root, "prop-tab", ["data-tab", "content"]));
		await settle(h);
		expect(role(h.root, "chart-edit")?.textContent).toBe("編輯圖表");
		expect(role<HTMLInputElement>(h.root, "chart-native")?.checked).toBe(false);
		expect(isOpen(h)).toBe(false);
	});

	it("C02 the edit button opens the window on the visual page with the chart's id in the title", async () => {
		const h = await open();
		await openChart(h, "c1");
		expect(isOpen(h)).toBe(true);
		expect(role(h.root, "chart-target")?.textContent).toBe("圖表：c1");
		expect(role(h.root, "chart-tab", ["data-tab", "vis"])?.dataset.on).toBe("true");
		expect(keys(h)).toContain("圖種|select|");
		expect(role<HTMLButtonElement>(h.root, "chart-apply")?.disabled).toBe(true);
		expect(role(h.root, "chart-apply")?.title).toBe("視覺編輯的改動已即時反映在畫布上，不需要按套用");
	});

	it("C02 the close button, OK and Escape (with the focus in it) close it", async () => {
		const h = await open();
		await openChart(h, "c1");
		click(role(h.root, "chart-close"));
		expect(isOpen(h)).toBe(false);
		await openChart(h, "c1");
		click(role(h.root, "chart-ok"));
		expect(isOpen(h)).toBe(false);
		await openChart(h, "c1");
		(field(h, "圖種|select|") as HTMLElement).focus();
		press(h, "Escape");
		expect(isOpen(h)).toBe(false);
	});

	it("C02 Escape with the focus elsewhere leaves the window open", async () => {
		const h = await open();
		await openChart(h, "c1");
		(document.activeElement as HTMLElement | null)?.blur();
		press(h, "Escape");
		expect(isOpen(h)).toBe(true);
	});

	it("C02 changing the page closes the window", async () => {
		const h = await open();
		await openChart(h, "c1");
		h.ed.openPage("p2");
		await settle(h);
		expect(isOpen(h)).toBe(false);
	});

	it("C02 deleting the chart closes the window", async () => {
		const h = await open();
		await openChart(h, "c1");
		h.ed.setSelection(["c1"]);
		press(h, "Delete");
		await settle(h);
		expect(isOpen(h)).toBe(false);
	});

	it("C02 the option JSON tab is there and switching back draws the visual page again", async () => {
		const h = await open();
		await openChart(h, "c1");
		click(role(h.root, "chart-tab", ["data-tab", "json"]));
		expect(role(h.root, "chart-tab", ["data-tab", "json"])?.dataset.on).toBe("true");
		expect(modal(h)?.querySelector<HTMLElement>(".dje-chart-vis")?.hidden).toBe(true);
		click(role(h.root, "chart-tab", ["data-tab", "vis"]));
		expect(keys(h).length).toBeGreaterThan(5);
	});

	it("C02 the window is for the chart it was opened for: opening another one points it there", async () => {
		const h = await open();
		await openChart(h, "c1");
		await openChart(h, "c2");
		expect(role(h.root, "chart-target")?.textContent).toBe("圖表：c2");
		expect(keys(h)).toContain("系列外觀|A|color|線與資料點的顏色");
	});
});

describe("C02 edits write only their own cell as one undo step", () => {
	it("C02 a tick writes its cell and leaves the hand-written settings alone", async () => {
		const h = await open();
		await openChart(h, "c2");
		const before = structuredClone(optionOf(h, "c2"));
		await tickBox(h, "圖例|check|顯示");
		const op = optionOf(h, "c2");
		expect((op.legend as Rec).show).toBe(false);
		expect((op.legend as Rec).data).toEqual(["A", "B"]);
		expect(op.tooltip).toEqual(before.tooltip);
		expect(op.series).toEqual(before.series);
	});

	it("C02 undo takes one change back and the window follows", async () => {
		const h = await open();
		await openChart(h, "c2");
		const before = structuredClone(optionOf(h, "c2"));
		await tickBox(h, "圖例|check|顯示");
		h.ed.undo();
		await settle(h);
		expect(optionOf(h, "c2")).toEqual(before);
		expect((field(h, "圖例|check|顯示") as HTMLInputElement).checked).toBe(true);
	});

	it("C02 Ctrl+Z with the focus in an entered field of the window undoes the deck", async () => {
		const h = await open();
		await openChart(h, "c2");
		await tickBox(h, "圖例|check|顯示");
		(field(h, "圖例|select|") as HTMLElement | null)?.focus();
		press(h, "z", { ctrlKey: true });
		await settle(h);
		expect((optionOf(h, "c2").legend as Rec).show).toBeUndefined();
	});

	it("C02 Ctrl+Z in a field whose text has not been entered is left to the field", async () => {
		const h = await open();
		await openChart(h, "c1");
		const box = field(h, "標題|text|圖表標題") as HTMLInputElement;
		box.focus();
		box.value = "half";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		press(h, "z", { ctrlKey: true });
		await settle(h);
		expect(box.value).toBe("half");
	});

	it("C02 a typed title is written and an empty one deletes only the text", async () => {
		const h = await open();
		await openChart(h, "c2");
		await type(h, "標題|text|圖表標題", "Sales");
		expect((optionOf(h, "c2").title as Rec).text).toBe("Sales");
		await type(h, "標題|text|圖表標題", "");
		expect(optionOf(h, "c2").title).toEqual({ subtext: "hand", left: "center" });
	});

	it("C02 a colour picked from the palette is written to its cell", async () => {
		const h = await open();
		await openChart(h, "c1");
		await pickColor(h, "系列外觀|S1|color|系列顏色", "2B2140");
		const s = (optionOf(h, "c1").series as Rec[])[0] as Rec;
		expect((s.itemStyle as Rec).color).toBe("#2B2140");
		expect(role(h.root, "palette")).toBeNull();
	});

	it("C02 the palette opens under its row and Escape takes it away without closing the window", async () => {
		const h = await open();
		await openChart(h, "c1");
		click(field(h, "系列外觀|S1|color|系列顏色"));
		await settle(h);
		expect(role(h.root, "palette")).not.toBeNull();
		press(h, "Escape");
		expect(role(h.root, "palette")).toBeNull();
		expect(isOpen(h)).toBe(true);
	});

	it("C02 the window changes make the slide draw again", async () => {
		const h = await open();
		await openChart(h, "c1");
		const before = h.ed.layout.slide.innerHTML;
		await pickColor(h, "系列外觀|S1|color|系列顏色", "2B2140");
		expect(h.ed.layout.slide.innerHTML).not.toBe(before);
	});
});

describe("C02 changing the chart type", () => {
	it("C02 a chart with several series asks before it becomes a pie, and No leaves it as it is", async () => {
		const h = await open();
		await openChart(h, "m1");
		h.answers.push(false);
		await type(h, "圖種|select|", "pie");
		expect(h.asked).toEqual(["圓餅圖只能畫一個系列。轉換後只保留第一個系列「A」，其餘 1 個會被移除。要繼續嗎？"]);
		expect(((optionOf(h, "m1").series as Rec[])[0] as Rec).type).toBe("bar");
		expect((field(h, "圖種|select|") as HTMLSelectElement).value).toBe("bar");
		h.ed.undo();
		await settle(h);
		expect((optionOf(h, "m1").series as Rec[]).length).toBe(2);
	});

	it("C02 Yes makes the pie with the first series only", async () => {
		const h = await open();
		await openChart(h, "m1");
		h.answers.push(true);
		await type(h, "圖種|select|", "pie");
		const s = optionOf(h, "m1").series as Rec[];
		expect(s.length).toBe(1);
		expect(s[0]?.type).toBe("pie");
	});

	it("C02 a chart the panel does not cover has no type list to change and says why", async () => {
		const h = await open();
		await openChart(h, "n3");
		expect((field(h, "圖種|select|") as HTMLSelectElement).disabled).toBe(true);
		expect(h.root.querySelector('[data-role="chart-hint"]')?.textContent).toContain("heatmap");
	});
});

describe("C02 native charts", () => {
	it("C02 with native export on, the PNG-only settings are off with the reason, and ticking it off in the panel brings them back", async () => {
		const h = await open();
		await openChart(h, "n1");
		const radius = field(h, "系列外觀|S1|number|圓角") as HTMLInputElement;
		expect(radius.disabled).toBe(true);
		expect(radius.title).toBe("原生圖表無此設定。要使用請先取消側欄的「匯出為原生圖表」");
		expect(radius.dataset.png).toBe("true");
		const box = role<HTMLInputElement>(h.root, "chart-native") as HTMLInputElement;
		box.checked = false;
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await settle(h);
		expect((field(h, "系列外觀|S1|number|圓角") as HTMLInputElement).disabled).toBe(false);
		expect((h.ed.deck.pages[1]?.elements.find((e) => e.id === "n1") as { native?: boolean }).native).toBeUndefined();
	});

	it("C02 the native tick is off and disabled for a chart that cannot be native", async () => {
		const h = await open();
		h.ed.openPage("p2");
		await settle(h);
		h.ed.setSelection(["n6"]);
		click(role(h.root, "prop-tab", ["data-tab", "content"]));
		await settle(h);
		expect(role<HTMLInputElement>(h.root, "chart-native")?.disabled).toBe(true);
	});

	it("C02 ticking native in the panel is one undo step", async () => {
		const h = await open();
		h.ed.setSelection(["c1"]);
		click(role(h.root, "prop-tab", ["data-tab", "content"]));
		await settle(h);
		const box = role<HTMLInputElement>(h.root, "chart-native") as HTMLInputElement;
		box.checked = true;
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await settle(h);
		const el = (): { native?: boolean } => h.ed.deck.pages[0]?.elements.find((e) => e.id === "c1") as { native?: boolean };
		expect(el().native).toBe(true);
		h.ed.undo();
		await settle(h);
		expect(el().native).toBeUndefined();
	});
});

describe("C02 a locked data label", () => {
	it("C02 a data label with a formatter template is locked and says so", async () => {
		const h = await open();
		await openChart(h, "n5");
		const box = field(h, "資料標籤|check|顯示") as HTMLInputElement;
		expect(box.disabled).toBe(true);
		expect(box.title).toBe("有自訂 formatter 樣板，請用 option JSON 分頁編輯");
		expect(h.root.querySelectorAll(".dje-chart-lock").length).toBe(1);
	});
});

describe("C02 the window's English", () => {
	it("C02 every text of the window has an English line for every chart of the test deck", async () => {
		const h = await open("en");
		for (const id of ["c1", "c2", "c3", "n1", "n3", "n5", "n6", "m1"]) {
			await openChart(h, id);
			const text = (modal(h)?.textContent ?? "") + Array.from(modal(h)?.querySelectorAll<HTMLElement>("[title]") ?? []).map((n) => n.title).join("");
			expect({ id, chinese: /[一-鿿]/.test(text) ? text.match(/.{0,12}[一-鿿]+.{0,6}/g) : null }).toEqual({ id, chinese: null });
		}
	});
});

describe("C02 pie to bar", () => {
	it("C02 a pie with data and no axes becomes a bar chart with a category axis and a value axis, and undo brings the pie back", async () => {
		const h = await open();
		await openChart(h, "d1");
		await type(h, "圖種|select|", "bar");
		const op = optionOf(h, "d1");
		expect((op.series as Rec[])[0]?.type).toBe("bar");
		expect((op.xAxis as Rec).data).toEqual(["Red", "Blue"]);
		h.ed.undo();
		await settle(h);
		expect(((optionOf(h, "d1").series as Rec[])[0] as Rec).type).toBe("pie");
		expect((field(h, "圖種|select|") as HTMLSelectElement).value).toBe("pie");
	});
});

describe("C02 undo with the focus in a box", () => {
	it("C02 Ctrl+Z in a number box that was entered is left to the box, as in the reference", async () => {
		const h = await open();
		await openChart(h, "c1");
		const box = field(h, "座標軸|number|類別傾斜") as HTMLInputElement;
		box.focus();
		box.value = "30";
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await settle(h);
		expect(press(h, "z", { ctrlKey: true })).toBe(false);
		expect((((optionOf(h, "c1").xAxis as Rec).axisLabel ?? {}) as Rec).rotate).toBe(30);
	});
});

describe("C02 undo follows", () => {
	it("C02 a typed number then a tick then undo shows the tick back in the form", async () => {
		const h = await open();
		await openChart(h, "c2");
		await type(h, "標題|number|字級", "28");
		await tickBox(h, "座標軸|check|刻度");
		expect((field(h, "座標軸|check|刻度") as HTMLInputElement).checked).toBe(false);
		press(h, "z", { ctrlKey: true });
		await settle(h);
		expect((field(h, "座標軸|check|刻度") as HTMLInputElement).checked).toBe(true);
	});
});

describe("C02 moving the window", () => {
	it("C02 dragging the title bar moves the window by the distance and a press on the close button does not start a drag", async () => {
		const h = await open();
		await openChart(h, "c1");
		const win = modal(h) as HTMLElement;
		win.getBoundingClientRect = () => {
			const left = parseFloat(win.style.left) || 700;
			const top = parseFloat(win.style.top) || 90;
			return { left, top, right: left + 100, bottom: top + 50, width: 100, height: 50, x: left, y: top } as DOMRect;
		};
		const head = win.querySelector<HTMLElement>(".dje-chart-head") as HTMLElement;
		const ev = (type: string, x: number, y: number): MouseEvent => new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
		role(h.root, "chart-close")?.dispatchEvent(ev("pointerdown", 710, 100));
		head.dispatchEvent(ev("pointermove", 400, 300));
		expect(win.style.left).toBe("");
		head.dispatchEvent(ev("pointerdown", 720, 100));
		head.dispatchEvent(ev("pointermove", 620, 300));
		head.dispatchEvent(ev("pointerup", 620, 300));
		expect([win.style.left, win.style.top]).toEqual(["600px", "290px"]);
	});
});
