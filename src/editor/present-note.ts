/* The one line a slide show says something in (P03), over the bottom of its black area: a notice of the program around
 * the editor would be covered by the show. There is one line, filled and emptied, so nothing piles up; it is there from
 * the start, which is how a screen reader comes to read what is put into it. */
import { h } from "./dom";
import { drop, later, type Timer } from "./timers";
import type { Translate } from "./i18n";
import type { DeadLink } from "../core/model/show";
import type { Link } from "../core/model/types";

const STAYS_MS = 4000;
/** An address longer than this is cut in the middle: both ends tell what it is. */
const LONGEST = 60;

function shortened(address: string): string {
	const chars = Array.from(address);
	if (chars.length <= LONGEST) return address;
	return `${chars.slice(0, 39).join("")}…${chars.slice(-20).join("")}`;
}

/** Why the link was not opened, in the words of the editor. */
export function deadLinkLine(t: Translate, why: DeadLink, link: Link): string {
	const address = shortened(link.url ?? "");
	if (why === "page") return t("簡報裡沒有第 {0} 頁，這個連結打不開", Number(link.slide));
	if (why === "file") return t("放映時不會打開電腦上的檔案或資料夾：{0}", address);
	if (why === "program") return t("放映時不會開啟其他程式：{0}", address);
	if (why === "www") return t("網址開頭少了 https://，打不開：{0}", address);
	return t("打不開這個網址：{0}", address);
}

export class PresentNote {
	readonly node: HTMLElement;
	private timer: Timer | null = null;

	constructor(private readonly win: Window) {
		this.node = h(win.document, "div", { cls: "dje-present-note", role: "present-note", attrs: { role: "status" } });
	}

	/** Puts `line` there, as text, in place of what was there. */
	say(line: string): void {
		this.clear();
		this.node.textContent = line;
		this.timer = later(this.win, () => this.clear(), STAYS_MS);
	}

	/** Nothing is said and nothing is left waiting. */
	clear(): void {
		drop(this.timer);
		this.timer = null;
		this.node.textContent = "";
	}
}
