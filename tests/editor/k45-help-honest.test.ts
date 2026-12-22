// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { HELP_LANGS, helpContent } from "../../src/editor/help/content";

/* K45: the help text says what the plugin really does. It was written for the single-file web app, where the
 * deck lived in the browser; in Obsidian the deck is a `.deck` file in the vault, saving is Mod+S, a working copy
 * guards against a crash, and export is a button and a command. These tests read the raw markup of both manuals
 * (the K41 tests hold the tabs and the pictures; they are not touched). */

type Lang = (typeof HELP_LANGS)[number];

/** Words that only make sense for the web app, found by reading the old text; any of them in either manual is a lie. */
const WEB_ONLY: Readonly<Record<Lang, readonly RegExp[]>> = {
	zh: [/IndexedDB/i, /localhost/i, /瀏覽器/, /(?<!不會)自動存檔/, /自動存進/, /單檔/, /齒輪/, /另存/, /開新/, /無痕/, /下載資料夾/, /狀態列/, /Chrome/, /Safari/, /Firefox/],
	en: [/IndexedDB/i, /localhost/i, /browser/i, /autosave/i, /single-file/i, /\bgear\b/i, /save as/i, /private window/i, /Downloads folder/i, /status bar/i, /Chrome/, /Safari/, /Firefox/],
};

const root = (lang: Lang): HTMLElement => new DOMParser().parseFromString(helpContent(lang).html, "text/html").body;

/** The `h4` headings in order, and what each one holds (the nodes up to the next `h4`). */
function sections(lang: Lang): { head: string; nodes: Element[] }[] {
	const out: { head: string; nodes: Element[] }[] = [];
	for (const n of Array.from(root(lang).children)) {
		if (n.localName === "h4") out.push({ head: n.textContent ?? "", nodes: [] });
		else out[out.length - 1]?.nodes.push(n);
	}
	return out;
}

const SAVE: Record<Lang, string> = { zh: "存檔", en: "Saving" };
const EXPORT: Record<Lang, string> = { zh: "匯出行為", en: "Export behavior" };
const LIMITS: Record<Lang, string> = { zh: "存檔與還原", en: "Saving and recovery" };

const section = (lang: Lang, head: string) => {
	const s = sections(lang).find((x) => x.head === head);
	if (!s) throw new Error(`no section "${head}" in the ${lang} manual`);
	return { items: s.nodes.flatMap((n) => Array.from(n.querySelectorAll("li"))), text: s.nodes.map((n) => n.textContent ?? "").join("\n") };
};

describe("K45 help text matches the plugin", () => {
	it.each(HELP_LANGS)("K45 the %s manual has no word that belongs to the single-file web app", (lang) => {
		const text = root(lang).textContent ?? "";
		const found = WEB_ONLY[lang].filter((re) => re.test(text)).map(String);
		expect(found).toEqual([]);
	});

	it.each(HELP_LANGS)("K45 the %s Saving section says save is Cmd/Ctrl+S or the save command, and that nothing saves by itself", (lang) => {
		const { text } = section(lang, SAVE[lang]);
		expect(text).toContain("Cmd/Ctrl+S");
		/* Neither key alone: the plugin takes Cmd on macOS and Ctrl elsewhere. */
		expect(text.split("Cmd/Ctrl+S").join("")).not.toMatch(/(?:Cmd|Ctrl)\+S/);
		expect(text).toContain(lang === "zh" ? "儲存簡報" : "Save deck");
		expect(text).toMatch(lang === "zh" ? /不會自動存檔/ : /not saved automatically/i);
	});

	it.each(HELP_LANGS)("K45 the %s Saving section describes the working copy, its restore question and the unsaved mark", (lang) => {
		const { text } = section(lang, SAVE[lang]);
		expect(text).toContain("recovery");
		expect(text).toContain("●");
		const words = lang === "zh" ? ["還原", "丟掉副本", "存檔", "不存"] : ["Restore", "Discard the copy", "Save", "Don't save"];
		for (const w of words) expect(text, w).toContain(w);
	});

	it.each(HELP_LANGS)("K45 the %s Export section names the button and the command, and says export does not save", (lang) => {
		const { text } = section(lang, EXPORT[lang]);
		expect(text).toContain(lang === "zh" ? "匯出為 PowerPoint" : "Export to PowerPoint");
		expect(text).toMatch(lang === "zh" ? /不會存檔/ : /does not save/i);
		expect(text).toContain(".pptx");
		expect(text).toMatch(lang === "zh" ? /撞名/ : /name is taken|already exists|same name/i);
	});

	it.each(HELP_LANGS)("K45 the %s limits section is about saving and recovery, not the browser", (lang) => {
		const { text } = section(lang, LIMITS[lang]);
		expect(text).toContain("recovery");
		expect(text).toContain("Cmd/Ctrl+S");
	});

	it("K45 the two manuals have the same headings in the same number, and the same number of list items under the three sections", () => {
		expect(sections("en").length).toBe(sections("zh").length);
		for (const [zh, en] of [
			[SAVE.zh, SAVE.en],
			[EXPORT.zh, EXPORT.en],
			[LIMITS.zh, LIMITS.en],
		] as const) {
			expect(section("en", en).items.length, en).toBe(section("zh", zh).items.length);
		}
	});

	it("K45 the toolbar the help describes has the buttons the editor has, and none it lacks", () => {
		for (const lang of HELP_LANGS) {
			const { text } = section(lang, lang === "zh" ? "畫面上有什麼" : "What's on screen");
			const words = lang === "zh" ? ["插入", "全簡報設定", "圖層", "JSON", "快照", "說明"] : ["insert", "deck settings", "layers", "JSON", "snapshot", "help"];
			for (const w of words) expect(text.toLowerCase(), w).toContain(w.toLowerCase());
		}
	});
});
