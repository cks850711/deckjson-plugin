// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { docUi } from "../../src/shell/doc-ui";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { createKit } from "../../src/shell/kit";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { until } from "./doc-rig";
import { Vault, env } from "./memory-vault";

// W05: the words and questions of saving and the working copy, in both interface languages.

afterEach(resetFakes);

function ui(lang: string) {
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: env(new Vault()) });
	return docUi(kit, () => "Notes/talk.deck", () => ({ doc: document }));
}
const modal = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;

describe("F06 the question about an unsaved copy", () => {
	it("F06 in Chinese: names the deck, says when, offers 還原 first and 丟掉副本; a file changed since adds a warning", async () => {
		const asked = ui("zh-TW").askRestore({ savedAt: 1_700_000_000_000, stale: false });
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines).toHaveLength(2);
		expect(modal().shown.lines[0]).toContain("「talk」");
		expect(modal().shown.buttons).toEqual(["還原", "丟掉副本"]);
		modal().button("還原").click();
		expect(await asked).toBe(true);
		const stale = ui("zh-TW").askRestore({ savedAt: 1, stale: true });
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.lines).toHaveLength(3);
		modal().button("丟掉副本").click();
		expect(await stale).toBe(false);
	});

	it("F06 in English the same questions, with the same buttons in the same order", async () => {
		const asked = ui("en").askRestore({ savedAt: 1_700_000_000_000, stale: true });
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines[0]).toContain("“talk”");
		expect(modal().shown.lines).toHaveLength(3);
		expect(modal().shown.buttons).toEqual(["Restore", "Discard the copy"]);
		modal().close();
		expect(await asked).toBe(true);
	});
});

describe("F05 the question before replacing a file that changed", () => {
	it("F05 cancel is the main button and closing the question does not replace anything", async () => {
		const a = ui("zh-TW").askOverwrite();
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual(["取消", "取代並存檔"]);
		expect(modal().button("取消").classList.contains("mod-cta")).toBe(true);
		modal().close();
		expect(await a).toBe(false);
		const b = ui("en").askOverwrite();
		await until(() => FakeModal.made.length === 2);
		modal().button("Replace and save").click();
		expect(await b).toBe(true);
	});
});

describe("F05 the notices", () => {
	it("F05 a failed save names the deck and the reason; a file left damaged says so; both languages", () => {
		ui("zh-TW").saveFailed("disk full");
		ui("en").saveFailed("disk full", true);
		expect(FakeNotice.made[0]?.message).toContain("無法儲存「talk」：disk full");
		expect(FakeNotice.made[1]?.message).toContain("Could not save “talk”: disk full");
		expect(FakeNotice.made[1]?.message).toContain("may be damaged");
		expect(FakeNotice.made[0]?.message).not.toContain("損壞");
	});

	it("F06 a copy that cannot be kept is told, and so is one that cannot be read", () => {
		ui("zh-TW").copyFailed("no space");
		ui("en").copyUnreadable();
		expect(FakeNotice.made[0]?.message).toContain("no space");
		expect(FakeNotice.made[1]?.message).toContain("“talk”");
	});

	it("F05 the Save command has a name in both languages", () => {
		expect(dialogStringsFor("zh-TW").saveCommand).toBe("儲存簡報");
		expect(dialogStringsFor("en").saveCommand).toBe("Save deck");
	});
});
