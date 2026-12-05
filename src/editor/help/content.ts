/* The help manual of each language (K41): the text as markup and the pictures as data, and the cutting of
 * the text into tabs. The text of a language is not translated word by word (a sentence holds <b>, <code>
 * and <kbd>, and the word order differs), so each language has a whole manual of its own; the tests hold
 * the two to the same tabs and the same pictures on them. The markup reaches the page only through the
 * sanitizer (setHTML). */
import { setHTML } from "../../core/render/sanitize";
import { HELP_EN_A } from "./en-a";
import { HELP_EN_B } from "./en-b";
import { FIGS_EN } from "./en-figs";
import { HELP_ZH_A } from "./zh-a";
import { HELP_ZH_B } from "./zh-b";
import { FIGS_ZH } from "./zh-figs";
import type { HelpFig, HelpTab } from "./types";

export const HELP_LANGS = ["zh", "en"] as const;

export interface HelpContent {
	readonly html: string;
	readonly figs: Readonly<Record<string, HelpFig>>;
}

const CONTENT: Readonly<Record<(typeof HELP_LANGS)[number], HelpContent>> = {
	zh: { html: HELP_ZH_A + HELP_ZH_B, figs: FIGS_ZH },
	en: { html: HELP_EN_A + HELP_EN_B, figs: FIGS_EN },
};

export const helpContent = (lang: "zh" | "en"): HelpContent => CONTENT[lang];

/* Not `instanceof Element`: the nodes may belong to another window (a pop-out, or the sanitizer's own document). */
const isElement = (n: Node): n is Element => n.nodeType === 1;

/** A heading with `data-tab` opens a tab; a heading without one belongs to the tab before it. */
export function groupTabs(container: Element): HelpTab[] {
	const groups: { name: string; nodes: Node[] }[] = [];
	for (const n of Array.from(container.childNodes)) {
		const tab = isElement(n) && n.localName === "h4" ? n.getAttribute("data-tab") : null;
		if (tab) groups.push({ name: tab, nodes: [] });
		groups[groups.length - 1]?.nodes.push(n);
	}
	return groups.map((g) => ({
		name: g.name,
		nodes: g.nodes,
		figs: g.nodes.flatMap((n) => (isElement(n) ? Array.from(n.matches("[data-fig]") ? [n] : n.querySelectorAll("[data-fig]")) : [])).map((n) => n.getAttribute("data-fig") ?? ""),
		text: g.nodes.map((n) => n.textContent ?? "").join(""),
	}));
}

/** The tabs of `html`, cut in a scratch container of `doc`. */
export function splitTabs(doc: Document, html: string): HelpTab[] {
	const box = doc.createElement("div");
	setHTML(box, html);
	return groupTabs(box);
}
