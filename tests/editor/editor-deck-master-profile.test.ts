// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { PROFILE_MAX_BYTES } from "../../src/core/model/profile-io";
import { baseDeck, checkedOf, cleanUp, deckOf, enter, hf, open, openDialog, press, role, tick, undo, valueOf, type Harness, type Rec } from "./deck-helpers";

cleanUp();

const withMaster = (on: boolean) => ({
	...baseDeck(),
	master: { on, flatten: false, elements: [{ id: "m1", type: "shape", shape: "rect", x: 10, y: 10, w: 100, h: 40 }] },
});
const profileFile = (o: unknown, name = "p.profile.json") => new File([JSON.stringify(o)], name, { type: "application/json" });
const text = async (b: Blob): Promise<string> => await b.text();
const loadFile = async (h: Harness, file: File | null, remember = false): Promise<void> => {
	h.files.push(file);
	h.answers.push(remember);
	await press(h, "deck-profile-load");
	await tick();
	await tick();
};
const BRAND = { format: "deckjson-profile", version: 1, name: "Brand", stage: { w: 960, h: 720 }, zones: [{ name: "Logo", x: 1, y: 2, w: 3, h: 4 }], fonts: { ea: "Songti TC", latin: "Georgia", tableLatin: "Verdana" }, lang: "fr", author: "ignored" };

describe("K37 the master section", () => {
	it("K37 a deck with no master shows an unchecked switch and no export choice; turning it on makes an empty master", async () => {
		const h = await open();
		await openDialog(h);
		expect(checkedOf(h, "deck-master-on")).toBe(false);
		expect(role(h.root, "deck-master-export")).toBeNull();
		await press(h, "deck-master-on");
		expect(deckOf(h).master).toEqual({ on: true, flatten: false, elements: [] });
		expect(valueOf(h, "deck-master-export")).toBe("master");
	});

	it("K37 switching a master off keeps its elements and each switch is one undo step", async () => {
		const h = await open({ deck: withMaster(true) });
		await openDialog(h);
		expect(checkedOf(h, "deck-master-on")).toBe(true);
		await press(h, "deck-master-on");
		const m = () => deckOf(h).master as Rec;
		expect(m().on).toBe(false);
		expect(m().elements).toHaveLength(1);
		expect(role(h.root, "deck-master-export")).toBeNull();
		await undo(h);
		expect(m().on).toBe(true);
		expect(checkedOf(h, "deck-master-on")).toBe(true);
	});

	it("K37 the export choice writes flatten without touching the master's elements, and undo takes it back", async () => {
		const h = await open({ deck: withMaster(true) });
		await openDialog(h);
		await enter(h, "deck-master-export", "flat");
		expect((deckOf(h).master as Rec).flatten).toBe(true);
		expect((deckOf(h).master as Rec).elements).toHaveLength(1);
		await undo(h);
		expect((deckOf(h).master as Rec).flatten).toBe(false);
		expect(valueOf(h, "deck-master-export")).toBe("master");
	});

	it("K37 while the master is being edited the switch is not offered", async () => {
		const h = await open({ deck: withMaster(true) });
		h.ed.setMasterEdit(true, false);
		await openDialog(h);
		expect(role(h.root, "deck-master-on")).toBeNull();
		expect(role(h.root, "deck-master-export")).toBeNull();
	});
});

describe("K37 undo from the keyboard while the dialog is open", () => {
	it("K37 Ctrl+Z takes back the last change of the dialog, the boxes follow, and the other slide keys stay off", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-master-on");
		h.ed.setSelection(["t1"]);
		expect(h.ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }))).toBe(false);
		expect(h.ed.handleKey(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, cancelable: true }))).toBe(true);
		await tick();
		expect("master" in deckOf(h)).toBe(false);
		expect(checkedOf(h, "deck-master-on")).toBe(false);
	});
});

describe("K37 exporting a profile", () => {
	it("K37 export saves <name>.profile.json with the settings, footers and file properties only when set", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-profile-export");
		expect(h.saved).toHaveLength(1);
		expect(h.saved[0]?.name).toBe("預設.profile.json");
		const bare = JSON.parse(await text(h.saved[0]?.blob as Blob)) as Rec;
		expect(bare).toMatchObject({ format: "deckjson-profile", version: 1, stage: { w: 1280, h: 720 } });
		expect("docProps" in bare || "pageNum" in bare).toBe(false);
		await enter(h, "deck-info", "Ada", ["data-key", "author"]);
		await press(h, "deck-hf-on", hf("pageNum"));
		await press(h, "deck-profile-export");
		const full = JSON.parse(await text(h.saved[1]?.blob as Blob)) as Rec;
		expect(full).toMatchObject({ docProps: { author: "Ada" }, pageNum: { pos: "br" } });
	});

	it("K37 a name with characters a file name cannot hold is made safe; the deck is not touched", async () => {
		const h = await open();
		await openDialog(h);
		await loadFile(h, profileFile({ ...BRAND, name: "a/b:c" }));
		const before = JSON.stringify(deckOf(h));
		await press(h, "deck-profile-export");
		expect(h.saved[0]?.name).toBe("a_b_c.profile.json");
		expect(JSON.stringify(deckOf(h))).toBe(before);
	});

	it("K37 the dialog names the current profile", async () => {
		const h = await open();
		await openDialog(h);
		expect(role(h.root, "deck-profile-name")?.textContent).toBe("預設");
		await loadFile(h, profileFile(BRAND));
		expect(role(h.root, "deck-profile-name")?.textContent).toBe("Brand");
	});
});

describe("K37 loading a profile", () => {
	it("K37 load applies size, zones, fonts and language as one undo step and asks about the default", async () => {
		const h = await open();
		await openDialog(h);
		await loadFile(h, profileFile(BRAND), false);
		expect(deckOf(h)).toMatchObject({ stage: { w: 960, h: 720 }, lang: "fr", zones: [{ name: "Logo", x: 1, y: 2, w: 3, h: 4 }], fonts: { latin: "Georgia" }, profileName: "Brand" });
		expect("author" in deckOf(h)).toBe(false);
		expect(h.asked).toEqual(["已套用設定檔「Brand」。\n要同時設為「新簡報預設」嗎？"]);
		expect(h.remembered).toEqual([]);
		await undo(h);
		expect(deckOf(h)).toMatchObject({ stage: { w: 1280, h: 720 }, lang: "zh-TW" });
		expect(valueOf(h, "deck-stage-w")).toBe("1280");
	});

	it("K37 answering yes keeps only size, zones, fonts and language as the default, without a second message", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-hf-on", hf("pageNum"));
		await loadFile(h, profileFile(BRAND), true);
		expect(h.remembered).toHaveLength(1);
		expect(Object.keys(h.remembered[0] ?? {}).sort()).toEqual(["fonts", "format", "lang", "name", "stage", "version", "zones"]);
		expect(h.notices).toEqual([]);
		expect(deckOf(h).pageNum).toBeDefined();
	});

	it("K37 what the file leaves out is reset, and page number, date and properties stay when the file has none", async () => {
		const h = await open();
		await openDialog(h);
		await enter(h, "deck-info", "Keep", ["data-key", "author"]);
		await press(h, "deck-hf-on", hf("pageNum"));
		await loadFile(h, profileFile({ format: "deckjson-profile", lang: "fr" }));
		expect(deckOf(h)).toMatchObject({ zones: [], lang: "fr", author: "Keep" });
		expect(deckOf(h).pageNum).toBeDefined();
	});

	it("K37 a profile with bad values is cleaned up", async () => {
		const h = await open();
		await openDialog(h);
		const zones = [{ name: "x".repeat(40), x: 10.4, y: -5, w: 99999, h: 40.6 }, { name: "", x: 0, y: 0, w: 100, h: 100 }, "nope"];
		await loadFile(h, profileFile({ format: "deckjson-profile", stage: { w: 10, h: 99999 }, fonts: { latin: "  ", ea: 3 }, lang: "not a tag!", zones, pageNum: { pos: "zz", sizePt: 1e9, hack: 1 } }));
		const d = deckOf(h);
		expect(d.stage).toEqual({ w: 1280, h: 720 });
		expect(d.zones).toEqual([{ name: "x".repeat(20), x: 10, y: -5, w: 4000, h: 41 }, { name: "預留區", x: 0, y: 0, w: 100, h: 100 }]);
		expect((d.pageNum as Rec).sizePt).toBe(36);
		expect("hack" in (d.pageNum as Rec)).toBe(false);
	});

	it("K37 a file that is not a profile, not JSON, or far too large says so and changes nothing", async () => {
		const h = await open();
		await openDialog(h);
		const before = JSON.stringify(deckOf(h));
		await loadFile(h, profileFile({ format: "deckjson", version: 1, pages: [] }));
		await loadFile(h, profileFile({ stage: { w: 100, h: 100 } }));
		await loadFile(h, new File(["{oops"], "a.json"));
		await loadFile(h, new File(["x".repeat(PROFILE_MAX_BYTES + 1)], "big.json"));
		expect(h.notices).toEqual([
			"載入設定檔失敗：這不是 profile 檔（format 應為 deckjson-profile）",
			"載入設定檔失敗：這不是 profile 檔（format 應為 deckjson-profile）",
			"載入設定檔失敗：不是有效的 JSON 檔",
			"載入設定檔失敗：檔案太大，不像設定檔",
		]);
		expect(JSON.stringify(deckOf(h))).toBe(before);
		expect(h.asked).toEqual([]);
	});

	it("K37 cancelling the file picker does nothing; loading twice asks twice", async () => {
		const h = await open();
		await openDialog(h);
		await loadFile(h, null);
		expect(h.asked).toEqual([]);
		await loadFile(h, profileFile(BRAND));
		await loadFile(h, profileFile(BRAND));
		expect(h.asked).toHaveLength(2);
	});
});

describe("K37 set as the default for new decks", () => {
	it("K37 pressing it remembers size, zones, fonts and language and tells the user", async () => {
		const h = await open();
		await openDialog(h);
		await press(h, "deck-profile-default");
		expect(h.remembered).toHaveLength(1);
		expect(h.remembered[0]).toMatchObject({ stage: { w: 1280, h: 720 }, lang: "zh-TW" });
		expect(h.notices).toEqual(["已記住：之後「新簡報」會沿用目前的尺寸／預留區／字體／語言設定。"]);
	});

	it("K37 the clear button appears only once a default is remembered, and pressing it forgets it", async () => {
		const h = await open();
		await openDialog(h);
		expect(role(h.root, "deck-profile-clear")).toBeNull();
		await press(h, "deck-profile-default");
		expect(role(h.root, "deck-profile-clear")).not.toBeNull();
		await press(h, "deck-profile-clear");
		expect(h.remembered.at(-1)).toBeNull();
		expect(role(h.root, "deck-profile-clear")).toBeNull();
	});

	it("K37 a default remembered in an earlier session shows the clear button at once", async () => {
		const h = await open({ settings: { profile: { format: "deckjson-profile" } } });
		await openDialog(h);
		expect(role(h.root, "deck-profile-clear")).not.toBeNull();
	});

	it("K37 a shell that cannot keep it, or has no such service, gets a different message and no clear button", async () => {
		const a = await open();
		a.canRemember = false;
		await openDialog(a);
		await press(a, "deck-profile-default");
		expect(a.notices).toEqual(["目前的環境不能記住預設，請改用「匯出」保存。"]);
		expect(role(a.root, "deck-profile-clear")).toBeNull();
		const b = await open({ noRemember: true });
		await openDialog(b);
		await press(b, "deck-profile-default");
		expect(b.notices).toEqual(["目前的環境不能記住預設，請改用「匯出」保存。"]);
	});

	it("K37 agreeing at the load question in a shell that cannot keep it says so, the deck still has the profile", async () => {
		const h = await open();
		h.canRemember = false;
		await openDialog(h);
		await loadFile(h, profileFile(BRAND), true);
		expect(h.notices.at(-1)).toBe("目前的環境不能記住預設，請改用「匯出」保存。");
		expect(deckOf(h).lang).toBe("fr");
	});
});
