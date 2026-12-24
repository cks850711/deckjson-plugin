// @vitest-environment happy-dom
// K61: the question about an unsaved copy says "don't restore" instead of "throw the copy away", and says in its
// text that the copy is deleted then.
import { afterEach, describe, expect, it } from "vitest";
import { docUi } from "../../src/shell/doc-ui";
import { createKit } from "../../src/shell/kit";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { until } from "./doc-rig";

afterEach(() => resetFakes());

const ui = (lang: string) => docUi(createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: {} as never }), () => "talk.deck", () => ({ doc: document }));

describe("K61 the restore question", () => {
	it.each([
		["zh-TW", "不還原", "選「不還原」會刪掉這份副本，這些改動就找不回來了。"],
		["en", "Don't restore", "“Don't restore” deletes that copy, and the changes cannot be got back."],
	])("K61 (%s) offers not to restore and says that this deletes the copy", async (lang, label, warning) => {
		const asked = ui(lang).askRestore({ savedAt: 1_700_000_000_000, stale: false });
		await until(() => FakeModal.made.length === 1);
		const shown = FakeModal.made[0]!.shown;
		expect(shown.buttons[1]).toBe(label);
		expect(shown.lines.join("\n")).toContain(warning);
		FakeModal.made[0]!.button(label).click();
		expect(await asked).toBe(false);
	});
});
