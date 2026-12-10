// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { docUi } from "../../src/shell/doc-ui";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { createKit } from "../../src/shell/kit";
import { leftoverUi } from "../../src/shell/leftover-ui";
import { FakeModal, resetFakes } from "./dialog-fakes";
import { until } from "./doc-rig";
import { Vault, env } from "./memory-vault";

// T03: the four dialogs as the person sees them, in both languages: title, text, buttons, which button is the
// main one, and what every way of closing the dialog answers.

afterEach(resetFakes);

const kitFor = (lang: string) => createKit({ Modal: FakeModal as never, Notice: (class {}) as never, app: {} as never, getLanguage: () => lang, vault: env(new Vault()) });
const ui = (lang: string) => docUi(kitFor(lang), () => "Notes/talk.deck", () => ({ doc: document }));
const modal = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;
const cta = (m: FakeModal): string => Array.from(m.contentEl.querySelectorAll("button.mod-cta")).map((b) => b.textContent).join("|");

describe("T03 the dialog for a file changed outside", () => {
	it("T03 in Chinese: names the deck; 保留我的版本 is the main button; 載入磁碟版本 is the warning", async () => {
		const a = ui("zh-TW").askExternal();
		await until(() => FakeModal.made.length === 1);
		const m = modal();
		expect(m.shown.title).toBe("DeckJSON");
		expect(m.shown.lines[0]).toContain("「talk」");
		expect(m.shown.buttons).toEqual(["保留我的版本", "載入磁碟版本"]);
		expect(cta(m)).toBe("保留我的版本");
		m.button("載入磁碟版本").click();
		expect(await a).toBe("load");
	});

	it("T03 in English: the same dialog, the same order", async () => {
		const a = ui("en").askExternal();
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines[0]).toContain("“talk”");
		expect(modal().shown.buttons).toEqual([dialogStringsFor("en").externalKeep, dialogStringsFor("en").externalLoad]);
		expect(modal().shown.buttons).not.toEqual(["保留我的版本", "載入磁碟版本"]);
		modal().button(dialogStringsFor("en").externalKeep).click();
		expect(await a).toBe("keep");
	});

	it("T03 Escape, the close button and a click outside all keep the person's version", async () => {
		const a = ui("zh-TW").askExternal();
		await until(() => FakeModal.made.length === 1);
		modal().close();
		expect(await a).toBe("keep");
	});
});

describe("T03 the dialog before closing with unsaved edits", () => {
	it("T03 in Chinese: 存檔 is the main button, 不存 is the warning, 取消 stays; closing it any other way is 取消", async () => {
		const a = ui("zh-TW").askLeave();
		await until(() => FakeModal.made.length === 1);
		const m = modal();
		expect(m.shown.lines[0]).toContain("「talk」");
		expect(m.shown.buttons).toEqual(["存檔", "不存", "取消"]);
		expect(cta(m)).toBe("存檔");
		m.close();
		expect(await a).toBe("cancel");
		const b = ui("zh-TW").askLeave();
		await until(() => FakeModal.made.length === 2);
		modal().button("不存").click();
		expect(await b).toBe("discard");
		const c = ui("zh-TW").askLeave();
		await until(() => FakeModal.made.length === 3);
		modal().button("存檔").click();
		expect(await c).toBe("save");
	});

	it("T03 in English: three buttons with the same meaning in the same order", async () => {
		const s = dialogStringsFor("en");
		const a = ui("en").askLeave();
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual([s.leaveSave, s.leaveDiscard, s.cancel]);
		expect(modal().shown.lines[0]).toContain("“talk”");
		modal().button(s.cancel).click();
		expect(await a).toBe("cancel");
	});
});

describe("T03 the dialog for a copy left behind", () => {
	const info = (missing: boolean) => ({ path: "Notes/old.deck", savedAt: 1_700_000_000_000, missing });

	it("T03 file gone, in Chinese: offers 另存成新檔 first, then 丟掉副本 and 稍後; closing is 稍後", async () => {
		const a = leftoverUi(kitFor("zh-TW"), () => document).ask(info(true));
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines[0]).toContain("Notes/old.deck");
		expect(modal().shown.buttons).toEqual(["另存成新檔", "丟掉副本", "稍後"]);
		expect(cta(modal())).toBe("另存成新檔");
		modal().close();
		expect(await a).toBe("later");
		const b = leftoverUi(kitFor("zh-TW"), () => document).ask(info(true));
		await until(() => FakeModal.made.length === 2);
		modal().button("另存成新檔").click();
		expect(await b).toBe("recover");
	});

	it("T03 file there but not opened for a long time: offers 開啟 first", async () => {
		const a = leftoverUi(kitFor("zh-TW"), () => document).ask(info(false));
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual(["開啟", "丟掉副本", "稍後"]);
		modal().button("開啟").click();
		expect(await a).toBe("open");
		const b = leftoverUi(kitFor("zh-TW"), () => document).ask(info(false));
		await until(() => FakeModal.made.length === 2);
		modal().button("丟掉副本").click();
		expect(await b).toBe("discard");
	});

	it("T03 in English both variants use English buttons", async () => {
		const s = dialogStringsFor("en");
		const a = leftoverUi(kitFor("en"), () => document).ask(info(true));
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual([s.leftoverRecover, s.leftoverDiscard, s.leftoverLater]);
		modal().close();
		await a;
		const b = leftoverUi(kitFor("en"), () => document).ask(info(false));
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.buttons).toEqual([s.leftoverOpen, s.leftoverDiscard, s.leftoverLater]);
		modal().close();
		await b;
	});

	it("T03 the plugin unloading closes the question as 稍後, not as a discard", async () => {
		const kit = kitFor("zh-TW");
		const a = leftoverUi(kit, () => document).ask(info(true));
		await until(() => FakeModal.made.length === 1);
		kit.dispose();
		expect(await a).toBe("later");
	});
});
