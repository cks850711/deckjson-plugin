// @vitest-environment happy-dom
// K61: the start-up question about a left-over copy says what its button does (the copy is deleted, the deck
// file is not touched), and a notice of where something was saved says so when that is the top of the vault.
import { afterEach, describe, expect, it } from "vitest";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { createKit } from "../../src/shell/kit";
import { leftoverUi } from "../../src/shell/leftover-ui";
import type { LeftoverInfo } from "../../src/shell/leftovers";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { until } from "./doc-rig";

afterEach(() => resetFakes());

const kit = (lang: string) => createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: {} as never });
const info = (missing: boolean, tooBig = false): LeftoverInfo => ({ path: "Notes/old.deck", savedAt: 1_700_000_000_000, missing, tooBig });

const WORDS = {
	"zh-TW": { label: "刪掉副本", gone: "選「刪掉副本」會刪掉這份副本，這些改動就找不回來了。", file: "簡報檔本身不受影響。" },
	en: { label: "Delete the copy", gone: "“Delete the copy” deletes that copy, and the changes cannot be got back.", file: "The deck file itself is not touched." },
};

describe("K61 the question about a left-over copy", () => {
	it.each(["zh-TW", "en"] as const)("K61 (%s) names the button for what it does and says what is lost", async (lang) => {
		const { label, gone, file } = WORDS[lang];
		const cases = [
			{ item: info(true), fileThere: false },
			{ item: info(true, true), fileThere: false },
			{ item: info(false), fileThere: true },
		];
		for (const { item, fileThere } of cases) {
			const asked = leftoverUi(kit(lang), () => document).ask(item);
			await until(() => FakeModal.made.length === 1);
			const modal = FakeModal.made[0]!;
			const text = modal.shown.lines.join("\n");
			expect(modal.shown.buttons).toContain(label);
			expect(text).toContain(gone);
			/* Only a deck that is still there has a file to speak of. */
			expect(text.includes(file)).toBe(fileThere);
			modal.button(label).click();
			expect(await asked).toBe("discard");
			resetFakes();
		}
	});
});

describe("K61 where something was saved", () => {
	it.each([
		["zh-TW", "（庫的最上層）"],
		["en", " (top level of the vault)"],
	])("K61 (%s) says when it is the top level of the vault", (lang, note) => {
		const s = dialogStringsFor(lang);
		for (const say of [(p: string) => s.saved(p), (p: string) => s.leftoverRecovered(p)]) {
			expect(say("snap.png")).toContain(`snap.png${lang === "en" ? "" : "」"}`);
			expect(say("snap.png")).toContain(note);
			expect(say("Notes/snap.png")).not.toContain(note);
		}
		leftoverUi(kit(lang), () => document).recovered("old.deck");
		expect(FakeNotice.made[0]?.message).toContain(note);
	});
});
