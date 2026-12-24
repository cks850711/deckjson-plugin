// @vitest-environment happy-dom
// S09: every word of the link reminders is there in both interface languages: the English pack has
// each Chinese source string, and an English editor with the bar, its list and the panel mark open
// shows no Chinese.
import { describe, expect, it } from "vitest";
import { EN } from "../../src/editor/i18n/en";
import { enter, pick, tab } from "./layout-helpers";
import { chinese } from "./i18n-helpers";
import { cleanUp, linkDeck, open, press, role } from "./link-bar-helpers";

cleanUp();

const HAN = /[㐀-鿿]/;
const KEYS = [
	"⚠ 有連結要留意：{0}",
	"指向別台電腦的檔案 {0} 個",
	"使用特殊協定 {0} 個",
	"打開時已移除（不安全）{0} 個",
	"；",
	"查看",
	"移除這 {0} 個",
	"移除這 {0} 個\u0004one",
	"略過",
	"移除",
	"已移除",
	"指向別台電腦上的檔案：Windows 開啟時可能自動送出登入資訊，換一台電腦也多半打不開。連結照原樣保留與匯出。",
	"使用特殊協定：點下去會交給系統裡對應的程式處理，只在裝了該程式的電腦上有用。連結照原樣保留與匯出。",
	"貼上的內容帶有指向別台電腦的檔案或使用特殊協定的連結：{0} 個，已照原樣保留。",
];

describe("S09 both languages", () => {
	it("S09 the English pack has every string of the reminders, and none of its values has Chinese in it", () => {
		for (const k of KEYS) {
			expect(Object.prototype.hasOwnProperty.call(EN, k), k).toBe(true);
			expect(HAN.test(EN[k] ?? ""), k).toBe(false);
		}
		expect(Object.keys(EN).some((k) => k.startsWith("指向別台電腦的檔案：Windows"))).toBe(true);
	});

	it("S09 an English editor shows no Chinese in the bar, its list or the panel mark", async () => {
		const { root } = await open(linkDeck(), "en");
		press(role(root, "link-bar-view"));
		await pick(root, "s1");
		await tab(root, "effects");
		await enter(root, "object-link", "\\\\server\\share\\x.pdf");
		expect(role(root, "link-flag")).not.toBeNull();
		const own = [role(root, "link-bar"), role(root, "link-list"), role(root, "link-flag"), role(root, "link-mark")].flatMap((n) => (n ? chinese(n) : []));
		expect(own).toEqual([]);
	});
});
