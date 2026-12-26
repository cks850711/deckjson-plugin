/* The environment profile section of the whole-deck settings dialog (K37): the deck's size, zones,
 * fonts, language, page number, date and file properties written to a `<name>.profile.json`, a
 * profile file loaded onto the deck, and "set as the default for new decks".
 *
 * A loaded file is foreign input: core/model/profile-io.ts limits its size and reads only the fields
 * it knows. Loading is one undo step, then the user is asked whether it should also become the
 * default. The default itself is kept by the shell (`services.rememberProfile`, in the plugin's
 * settings); a shell without it, or one that cannot write, makes the editor say so. */
import { FALLBACK_LANG } from "../core/model/constants";
import { applyProfileToDeck, profileFromDeck, readProfileText, type ProfileRefusal } from "../core/model/profile-io";
import { isLangTag, type Profile, type ProfileDefaults } from "../core/model/profile";
import { labelsFor } from "../core/render/labels";
import { edit, type DeckUi } from "./deck-edit";
import { button, note, row, sec, type Ctx } from "./deck-widgets";
import { h } from "./dom";
import type { EditorInstance } from "./instance";

/** What a profile's missing or invalid parts fall back to: the browser's language (`nav`) when it is a tag, else the interface's (`ui`). */
export function profileDefaults(nav: string, ui: string | undefined, eaFont: string): ProfileDefaults {
	const lang = isLangTag(nav) ? nav : ui && isLangTag(ui) ? ui : FALLBACK_LANG;
	const d = labelsFor(ui ?? lang).defaults;
	return { eaFont, lang, untitledProfile: d.untitledProfile, zone: d.zone, defaultProfile: d.defaultProfile };
}

export const profileEnv = (ed: EditorInstance): ProfileDefaults => profileDefaults(ed.win.navigator.language, ed.envLang, ed.defaults.eaFont);

export function profileSection(c: Ctx, remembered: boolean): HTMLElement {
	const name = c.deck.profileName || profileEnv(c.ed).defaultProfile;
	const kids: HTMLElement[] = [
		row(c, null, h(c.d, "span", { cls: "dje-prop-unit" }, [c.d.createTextNode(c.t("目前設定檔：")), h(c.d, "b", { role: "deck-profile-name", text: name }), c.d.createTextNode(c.t("。"))])),
		row(c, null, button(c, "deck-profile-export", c.t("匯出"), false, {}, "存成 .profile.json"), button(c, "deck-profile-load", c.t("載入"), false, {}, "讀入 .profile.json 並套用到本簡報")),
		row(c, null, button(c, "deck-profile-default", c.t("設為新簡報預設"), false, {}, "記住目前的尺寸、預留區、字體與語言，之後的新簡報沿用")),
	];
	if (remembered) kids.push(row(c, null, button(c, "deck-profile-clear", c.t("清除已記住的預設"), false, {}, "新簡報回到出廠設定")));
	kids.push(note(c, c.t("設定檔記錄尺寸、預留區、字體、語言，有設的話還有頁碼、日期與檔案屬性。載入會取代本簡報的尺寸、預留區、字體與語言，可以復原。")));
	return sec(c, "profile", "環境設定檔（profile）", kids);
}

const REFUSALS: Readonly<Record<ProfileRefusal, string>> = {
	notProfile: "載入設定檔失敗：這不是 profile 檔（format 應為 deckjson-profile）",
	notJson: "載入設定檔失敗：不是有效的 JSON 檔",
	tooLarge: "載入設定檔失敗：檔案太大，不像設定檔",
};

const safeFileName = (name: string): string => name.replace(/[\\/:*?"<>|]/g, "_").trim() || "profile";

/** Writes the deck's settings to `<name>.profile.json` through the shell's file service. */
export async function exportProfile(ed: EditorInstance): Promise<void> {
	const p = profileFromDeck(ed.deck, profileEnv(ed));
	const blob = new Blob([`${JSON.stringify(p, null, 1)}\n`], { type: "application/json" });
	if (!ed.services.saveFile) {
		ed.services.notify?.(ed.t("目前的環境不能存檔。"));
		return;
	}
	await ed.services.saveFile(`${safeFileName(p.name)}.profile.json`, blob);
}

/** Keeps the deck's current size, zones, fonts and language as the default for new decks; `quiet` says nothing when it worked. */
export async function rememberDefault(ed: EditorInstance, ui: DeckUi, quiet = false): Promise<void> {
	const p = profileFromDeck(ed.deck, profileEnv(ed));
	const own: Profile = { format: p.format, version: p.version, name: p.name, stage: p.stage, zones: p.zones, fonts: p.fonts, lang: p.lang };
	const kept = (await ed.services.rememberProfile?.(own)) === true;
	if (!kept || !quiet) ed.services.notify?.(ed.t(kept ? "已記住：之後「新簡報」會沿用目前的尺寸／預留區／字體／語言設定。" : "目前的環境不能記住預設，請改用「匯出」保存。"));
	if (kept) ui.remembered = true;
	ui.redraw();
}

export async function clearDefault(ed: EditorInstance, ui: DeckUi): Promise<void> {
	const done = (await ed.services.rememberProfile?.(null)) === true;
	ed.services.notify?.(ed.t(done ? "已清除記住的預設，之後的新簡報回到出廠設定。" : "目前的環境不能清除預設。"));
	if (done) ui.remembered = false;
	ui.redraw();
}

/** Picks a profile file, applies it as one undo step, and asks whether it should also be the default. */
export async function loadProfile(ed: EditorInstance, ui: DeckUi): Promise<void> {
	const file = await ed.services.pickFile?.(".json,application/json");
	if (!file) return;
	const text = await file.text().catch(() => null);
	const read = text === null ? ({ ok: false, why: "notJson" } as const) : readProfileText(text, file.size, profileEnv(ed));
	if (!read.ok) {
		ed.services.notify?.(ed.t(REFUSALS[read.why]));
		return;
	}
	edit(ed, ui, (d) => void applyProfileToDeck(d, read.profile));
	const yes = await ed.services.confirm?.(ed.t("已套用設定檔「{0}」。\n要同時設為「新簡報預設」嗎？", read.profile.name));
	/* Said yes to the question: the default is kept without a second message, unless it could not be. */
	if (yes) await rememberDefault(ed, ui, true);
}
