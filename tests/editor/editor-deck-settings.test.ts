// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { checkedOf, cleanUp, click, deckOf, enter, hf, isOpen, open, openDialog, press, role, sizeOf, swatch, tick, undo, valueOf, zoneField, zonesDrawn, type Rec } from "./deck-helpers";

cleanUp();

const slideEl = (h: { root: Element }) => role<HTMLElement>(h.root, "slide") as HTMLElement;
const nums = (h: { root: Element }) => Array.from(h.root.querySelectorAll<HTMLElement>('[data-role="page-number"]'));

describe("K37 the whole-deck settings dialog opens and closes", () => {
	it("K37 the toolbar button opens a dialog that shows the current settings", async () => {
		const h = await open();
		expect(isOpen(h)).toBe(false);
		await openDialog(h);
		expect(isOpen(h)).toBe(true);
		expect(valueOf(h, "deck-stage-w")).toBe("1280");
		expect(valueOf(h, "deck-stage-h")).toBe("720");
		expect(valueOf(h, "deck-lang")).toBe("zh-TW");
		expect(valueOf(h, "deck-font", ["data-slot", "latin"])).toBe("Arial");
		expect(valueOf(h, "deck-font-mode")).toBe("locked");
		expect(role(h.root, "deck-size-preset", ["data-preset", "16:9"])?.dataset.on).toBe("true");
		expect(checkedOf(h, "deck-hf-on", hf("pageNum"))).toBe(false);
	});

	it("K37 the x button, Done and Escape close it, and the keys of the slide leave it alone while it is open", async () => {
		const h = await open();
		for (const close of ["deck-close", "deck-ok"]) {
			await openDialog(h);
			click(role(h.root, close));
			expect(isOpen(h), close).toBe(false);
		}
		await openDialog(h);
		h.ed.setSelection(["t1"]);
		const del = new KeyboardEvent("keydown", { key: "Delete", cancelable: true });
		expect(h.ed.handleKey(del)).toBe(false);
		const esc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
		expect(h.ed.handleKey(esc)).toBe(true);
		expect(isOpen(h)).toBe(false);
		expect(h.ed.selIds).toEqual(["t1"]);
	});

	it("K37 the dialog is named in the interface language", async () => {
		const h = await open({ lang: "en" });
		expect(role(h.root, "deck-open")?.title).toContain("Deck settings");
		await openDialog(h);
		expect(role(h.root, "deck-ok")?.textContent).toBe("Done");
	});
});

describe("K37 stage size", () => {
	it("K37 the presets set the size and the one that matches lights up", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-size-preset", ["data-preset", "4:3"]);
		expect(sizeOf(h)).toEqual({ w: 960, h: 720 });
		expect(role(h.root, "deck-size-preset", ["data-preset", "4:3"])?.dataset.on).toBe("true");
		expect(role(h.root, "deck-size-preset", ["data-preset", "16:9"])?.dataset.on).toBeUndefined();
		await press(h, "deck-size-preset", ["data-preset", "16:10"]);
		expect(sizeOf(h)).toEqual({ w: 1152, h: 720 });
	});

	it("K37 a custom width keeps the height and no preset lights up; the limits are 160 to 4000 and 120 to 4000", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-stage-w", "1000");
		expect(sizeOf(h)).toEqual({ w: 1000, h: 720 });
		expect(h.root.querySelector('[data-role="deck-size-preset"][data-on="true"]')).toBeNull();
		await enter(h, "deck-stage-w", "50");
		expect(sizeOf(h).w).toBe(160);
		expect(valueOf(h, "deck-stage-w")).toBe("160");
		await enter(h, "deck-stage-h", "9999");
		expect(sizeOf(h).h).toBe(4000);
		await enter(h, "deck-stage-h", "10");
		expect(sizeOf(h).h).toBe(120);
		await enter(h, "deck-stage-w", "1300.6");
		expect(sizeOf(h).w).toBe(1301);
	});

	it("K37 the slide on the canvas takes the new size at once and the elements stay where they were", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-size-preset", ["data-preset", "4:3"]);
		await h.ed.render();
		expect(slideEl(h).style.width).toBe("960px");
		expect(h.ed.page().elements[0]).toMatchObject({ x: 100, y: 80 });
	});
});

describe("K37 fonts and language", () => {
	it("K37 each font slot is set, trimmed, and the slide follows (the font variables)", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-font", "  Georgia  ", ["data-slot", "latin"]);
		await enter(h, "deck-font", "Noto Serif TC", ["data-slot", "ea"]);
		await enter(h, "deck-font", "Courier New", ["data-slot", "tableLatin"]);
		expect(deckOf(h).fonts).toEqual({ ea: "Noto Serif TC", latin: "Georgia", tableLatin: "Courier New" });
		await h.ed.render();
		expect(slideEl(h).style.getPropertyValue("--font-latin")).toBe('"Georgia"');
		expect(slideEl(h).style.getPropertyValue("--font-ea")).toBe('"Noto Serif TC"');
	});

	it("K37 an empty font name is refused, the box goes back and no undo step is made", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-font", "Georgia", ["data-slot", "latin"]);
		await enter(h, "deck-font", "   ", ["data-slot", "ea"]);
		expect((deckOf(h).fonts as Rec).ea).not.toBe("");
		expect(valueOf(h, "deck-font", ["data-slot", "ea"])).toBe((deckOf(h).fonts as Rec).ea);
		await undo(h);
		expect((deckOf(h).fonts as Rec).latin).toBe("Arial");
	});

	it("K37 a language tag is kept, one that is not a tag is refused with a message and the box goes back", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-lang", "en-US");
		await enter(h, "deck-lang", "zh-Hant-TW");
		expect(deckOf(h).lang).toBe("zh-Hant-TW");
		await enter(h, "deck-lang", "en_US");
		await enter(h, "deck-lang", "e");
		expect(deckOf(h).lang).toBe("zh-Hant-TW");
		expect(valueOf(h, "deck-lang")).toBe("zh-Hant-TW");
		expect(h.notices).toEqual(["語言標記格式應如 zh-TW、en-US、ja-JP", "語言標記格式應如 zh-TW、en-US、ja-JP"]);
	});
});

describe("K37 file properties", () => {
	it("K37 author, company and subject are trimmed and an empty one removes only its own key", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-info", "   Ada Lovelace   ", ["data-key", "author"]);
		await enter(h, "deck-info", "ACME", ["data-key", "company"]);
		await enter(h, "deck-info", "Review", ["data-key", "subject"]);
		expect(deckOf(h)).toMatchObject({ author: "Ada Lovelace", company: "ACME", subject: "Review" });
		expect(valueOf(h, "deck-info", ["data-key", "author"])).toBe("   Ada Lovelace   ");
		await enter(h, "deck-info", "", ["data-key", "author"]);
		expect("author" in deckOf(h)).toBe(false);
		expect(deckOf(h)).toMatchObject({ company: "ACME", subject: "Review" });
	});

	it("K71 the title can be changed here; an empty one becomes the untitled name, and both can be undone", async () => {
		const h = await open();
		await openDialog(h);
		const before = deckOf(h).title;
		expect(valueOf(h, "deck-info", ["data-key", "title"])).toBe(before);
		await enter(h, "deck-info", "  Street trees  ", ["data-key", "title"]);
		expect(deckOf(h).title).toBe("Street trees");
		await enter(h, "deck-info", " ", ["data-key", "title"]);
		expect(deckOf(h).title).toBe("未命名簡報");
		await undo(h);
		expect(deckOf(h).title).toBe("Street trees");
		await undo(h);
		expect(deckOf(h).title).toBe(before);
	});

	it("K37 every file property can be undone (the reference could not undo these)", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-info", "Ada", ["data-key", "author"]);
		await enter(h, "deck-info", "ACME", ["data-key", "company"]);
		await undo(h);
		expect("company" in deckOf(h)).toBe(false);
		expect(deckOf(h).author).toBe("Ada");
		expect(valueOf(h, "deck-info", ["data-key", "company"])).toBe("");
		await undo(h);
		expect("author" in deckOf(h)).toBe(false);
		await enter(h, "deck-info", "Ada", ["data-key", "author"]);
		await enter(h, "deck-info", "", ["data-key", "author"]);
		await undo(h);
		expect(deckOf(h).author).toBe("Ada");
	});
});

describe("K37 page number and date", () => {
	it("K37 Show page number writes the defaults, the preview shows the page number and off removes only that key", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("pageNum"));
		expect(deckOf(h).pageNum).toEqual({ pos: "br", sizePt: 10, color: "888888" });
		await h.ed.render();
		expect(nums(h).map((n) => n.textContent)).toEqual(["1"]);
		await press(h, "deck-hf-on", hf("date"));
		expect(deckOf(h).date).toEqual({ pos: "bl", sizePt: 10, color: "888888", fmt: "auto" });
		await press(h, "deck-hf-on", hf("pageNum"));
		expect("pageNum" in deckOf(h)).toBe(false);
		expect(deckOf(h).date).toBeDefined();
	});

	it("K37 position, size (6 to 36 pt), colour from the palette and not-on-the-first-page", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("pageNum"));
		await press(h, "deck-hf-pos", ["data-hf-pos", "pageNum:bc"]);
		await enter(h, "deck-hf-size", "20", hf("pageNum"));
		expect(deckOf(h).pageNum).toMatchObject({ pos: "bc", sizePt: 20 });
		expect(role(h.root, "deck-hf-pos", ["data-hf-pos", "pageNum:bc"])?.dataset.on).toBe("true");
		await enter(h, "deck-hf-size", "99", hf("pageNum"));
		expect((deckOf(h).pageNum as Rec).sizePt).toBe(36);
		await enter(h, "deck-hf-size", "1", hf("pageNum"));
		expect((deckOf(h).pageNum as Rec).sizePt).toBe(6);
		await press(h, "deck-hf-color", hf("pageNum"));
		await swatch(h, "E63946");
		expect((deckOf(h).pageNum as Rec).color).toBe("E63946");
		await press(h, "deck-hf-skip", hf("pageNum"));
		expect((deckOf(h).pageNum as Rec).skipFirst).toBe(true);
		await h.ed.render();
		expect(nums(h)).toHaveLength(0);
		await press(h, "deck-hf-skip", hf("pageNum"));
		expect("skipFirst" in (deckOf(h).pageNum as Rec)).toBe(false);
	});

	it("K37 on the second page the preview says 2 and the first-page rule does not hide it", async () => {
		const h = await open();
		h.ed.openPage("d2");
		await h.ed.render();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("pageNum"));
		await press(h, "deck-hf-skip", hf("pageNum"));
		await h.ed.render();
		expect(nums(h).map((n) => n.textContent)).toEqual(["2"]);
	});

	it("K37 the date is automatic or a fixed text (trimmed, at most 60 characters) and fixed fills in today when there is no text", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("date"));
		expect(role(h.root, "deck-date-text")).toBeNull();
		await press(h, "deck-date-fmt", ["data-fmt", "fixed"]);
		expect((deckOf(h).date as Rec).fmt).toBe("fixed");
		expect(String((deckOf(h).date as Rec).text)).not.toBe("");
		await enter(h, "deck-date-text", "   Annual report   ");
		expect((deckOf(h).date as Rec).text).toBe("Annual report");
		await enter(h, "deck-date-text", "0123456789".repeat(7));
		expect(String((deckOf(h).date as Rec).text)).toHaveLength(60);
		await press(h, "deck-date-fmt", ["data-fmt", "auto"]);
		expect((deckOf(h).date as Rec).fmt).toBe("auto");
		await h.ed.render();
		expect(nums(h)).toHaveLength(1);
		await tick();
	});

	it("K37 the page number and the date sit on the same row, the date on the left by default", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("pageNum"));
		await press(h, "deck-hf-on", hf("date"));
		await h.ed.render();
		const [num, date] = nums(h);
		expect(num?.style.top).toBe(date?.style.top);
		expect(Number.parseFloat(num?.style.left ?? "0")).toBeGreaterThan(Number.parseFloat(date?.style.left ?? "0"));
	});
});

describe("K37 style mode and markdown shorthand", () => {
	it("K37 the style mode is locked or inherit", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-font-mode", "inherit");
		expect(deckOf(h).fontMode).toBe("inherit");
		await undo(h);
		expect(deckOf(h).fontMode).toBe("locked");
		expect(valueOf(h, "deck-font-mode")).toBe("locked");
	});

	it("K37 a syntax switch is stored only when it differs from the default, and the whole key goes when nothing differs", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-md-syntax", ["data-key", "strike"]);
		expect(deckOf(h).markdown).toEqual({ syntax: { strike: false } });
		await press(h, "deck-md-syntax", ["data-key", "math"]);
		expect(deckOf(h).markdown).toEqual({ syntax: { strike: false, math: false } });
		await press(h, "deck-md-syntax", ["data-key", "strike"]);
		await press(h, "deck-md-syntax", ["data-key", "math"]);
		expect("markdown" in deckOf(h)).toBe(false);
		await press(h, "deck-md-syntax", ["data-key", "html"]);
		await press(h, "deck-md-syntax", ["data-key", "mark"]);
		expect(checkedOf(h, "deck-md-syntax", ["data-key", "html"])).toBe(false);
	});

	it("K37 the highlight colour comes from the palette and choosing the default colour again removes the key", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-md-highlight");
		await swatch(h, "E63946");
		expect(deckOf(h).markdown).toEqual({ highlight: "E63946" });
		await press(h, "deck-md-highlight");
		click(role(h.root, "palette-tab", ["data-tab", "full"]));
		await enter(h, "palette-hex", "ffff00");
		await press(h, "palette-apply");
		expect("markdown" in deckOf(h)).toBe(false);
	});
});

describe("K37 reserved zones", () => {
	it("K37 the zones are drawn on the canvas as dashed boxes with their names, and follow the fields", async () => {
		const h = await open();
		await openDialog(h);
		expect(zonesDrawn(h).map((z) => [z.dataset.zone, z.style.left, z.style.top, z.style.width, z.style.height])).toEqual([
			["Logo", "960px", "20px", "280px", "90px"],
			["footer", "0px", "660px", "1280px", "60px"],
		]);
		await enter(h, "deck-zone-field", "100", zoneField("0:x"));
		await enter(h, "deck-zone-field", "400", zoneField("0:w"));
		await h.ed.render();
		expect(zonesDrawn(h)[0]?.style.left).toBe("100px");
		expect(zonesDrawn(h)[0]?.style.width).toBe("400px");
	});

	it("K37 a zone added is named by its number, sits at the top right of the current size, and the add button stops at 12", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-size-preset", ["data-preset", "4:3"]);
		await press(h, "deck-zone-add");
		expect((deckOf(h).zones as Rec[])[2]).toEqual({ name: "預留區3", x: 720, y: 0, w: 230, h: 115 });
		for (let i = 0; i < 12; i++) await press(h, "deck-zone-add");
		expect(deckOf(h).zones).toHaveLength(12);
	});

	it("K37 rename, an empty name, the limits of the fields, and delete", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-zone-name", "Brand");
		expect((deckOf(h).zones as Rec[])[0]?.name).toBe("Brand");
		await press(h, "deck-zone-add");
		const names = () => (deckOf(h).zones as Rec[]).map((z) => z.name);
		expect(names()).toEqual(["Brand", "footer", "預留區3"]);
		const box = h.root.querySelectorAll<HTMLInputElement>('[data-role="deck-zone-name"]')[1] as HTMLInputElement;
		box.value = "";
		box.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(names()[1]).toBe("預留區");
		await enter(h, "deck-zone-field", "0", zoneField("0:w"));
		await enter(h, "deck-zone-field", "9000", zoneField("1:h"));
		await enter(h, "deck-zone-field", "-99999", zoneField("1:x"));
		expect(deckOf(h).zones).toMatchObject([{ w: 1 }, { h: 4000, x: -4000 }, {}]);
		click(h.root.querySelectorAll('[data-role="deck-zone-delete"]')[0] ?? null);
		await tick();
		expect(names()).toEqual(["預留區", "預留區3"]);
	});
});

describe("K37 every change is one undo step and the dialog follows the undo", () => {
	it("K37 undo and redo take back a size, a font and a zone, and the boxes show it", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-size-preset", ["data-preset", "4:3"]);
		await enter(h, "deck-font", "Georgia", ["data-slot", "latin"]);
		await press(h, "deck-zone-add");
		await undo(h);
		expect(deckOf(h).zones).toHaveLength(2);
		await undo(h);
		expect(valueOf(h, "deck-font", ["data-slot", "latin"])).toBe("Arial");
		await undo(h);
		expect(valueOf(h, "deck-stage-w")).toBe("1280");
		h.ed.redo();
		await tick();
		expect(valueOf(h, "deck-stage-w")).toBe("960");
	});
});
