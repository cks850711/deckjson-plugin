/* Interface language of one editor instance. Keys are the Chinese source strings, as in the
 * reference implementation's language packs, so a pack can be compared with it line by line and
 * a missing translation shows the source text instead of a blank. `{0}`, `{1}`, ... are arguments.
 * The language is fixed when the instance is created (the shell passes Obsidian's setting); two
 * tabs never share or switch each other's language.
 * One Chinese word that needs two English ones takes two keys: what follows \u0004 in a key (the
 * gettext separator) says which meaning it is and is never shown. */
import { EN } from "./i18n/en";

export type Translate = (key: string, ...args: readonly (string | number)[]) => string;

export type LanguagePack = Readonly<Record<string, string>>;

/** Packs by language code prefix. Chinese is the source language and needs no pack. */
const PACKS: Readonly<Record<string, LanguagePack>> = { en: EN };

/** Language code the editor uses for `lang`: "zh" for any Chinese, "en" for everything else. */
export function uiLang(lang: string | undefined): "zh" | "en" {
	return String(lang ?? "").toLowerCase().startsWith("zh") ? "zh" : "en";
}

function fill(s: string, args: readonly (string | number)[]): string {
	return s.replace(/\{(\d+)\}/g, (m, i: string) => {
		const v = args[Number(i)];
		return v === undefined ? m : String(v);
	});
}

export function translator(lang: string | undefined): Translate {
	const code = uiLang(lang);
	const pack = code === "zh" ? undefined : PACKS[code];
	return (key, ...args) => {
		const s = pack && Object.prototype.hasOwnProperty.call(pack, key) ? pack[key] : undefined;
		return fill(s ?? (key.split("\u0004")[0] as string), args);
	};
}
