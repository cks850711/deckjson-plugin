/* Environment profile files (K37): the deck's settings written out as a `.profile.json`, and a
 * foreign one read back in. A profile file is outside input, so it has a size limit, only the
 * fields this code knows are read, and the footer settings and file properties go through the same
 * cleaning as a deck that is opened.
 *
 * Applying follows the reference: size, zones, fonts and language are always replaced (what the file
 * leaves out takes the default), page number, date and file properties only when the file has them.
 * Unlike the reference, a file that is not a profile (not an object, or no `deckjson-profile` format)
 * is refused instead of being applied as an empty profile that resets everything. */
import { normFooters } from "./normalize";
import { normProfile, type Profile, type ProfileDefaults } from "./profile";
import type { Deck } from "./types";
import { cloneJson, isObj, type Rec } from "./util";

/** A profile file bigger than this is not read (a real one is a few hundred bytes). */
export const PROFILE_MAX_BYTES = 1 << 20;
const INFO_MAX = 200;
const INFO_KEYS = ["author", "company", "subject"] as const;
const FOOTER_KEYS = ["pos", "sizePt", "color", "skipFirst", "fmt", "text"] as const;

/** Why a file was refused: it is too large, it is not JSON, or it is JSON that is not a profile. */
export type ProfileRefusal = "tooLarge" | "notJson" | "notProfile";

/** The deck's settings as a profile. The name is the deck's profile name. */
export function profileFromDeck(deck: Deck, env: Readonly<ProfileDefaults>): Profile {
	const p: Profile = {
		format: "deckjson-profile",
		version: 1,
		name: deck.profileName || env.defaultProfile,
		stage: { ...deck.stage },
		zones: cloneJson(deck.zones),
		fonts: { ...deck.fonts },
		lang: deck.lang,
	};
	if (deck.pageNum) p.pageNum = cloneJson(deck.pageNum);
	if (deck.date) p.date = cloneJson(deck.date);
	const info: Rec = {};
	for (const k of INFO_KEYS) if (deck[k]) info[k] = deck[k];
	if (Object.keys(info).length) p.docProps = info;
	return p;
}

/** Reads the text of a profile file; `ok` false says why not. */
export function readProfileText(text: string, size: number, env: Readonly<ProfileDefaults>): { ok: true; profile: Profile } | { ok: false; why: ProfileRefusal } {
	if (size > PROFILE_MAX_BYTES) return { ok: false, why: "tooLarge" };
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return { ok: false, why: "notJson" };
	}
	if (!isObj(raw) || raw.format !== "deckjson-profile") return { ok: false, why: "notProfile" };
	try {
		return { ok: true, profile: normProfile(raw, env) };
	} catch {
		/* A pathologically nested value in a field that is copied; JSON.parse itself already coped with it. */
		return { ok: false, why: "notJson" };
	}
}

/** A footer object cut down to the keys a footer has, so nothing else of a foreign file is copied. */
function footerOf(v: unknown): Rec | null {
	if (!isObj(v)) return null;
	const o: Rec = {};
	for (const k of FOOTER_KEYS) if (k in v) o[k] = v[k];
	return o;
}

/** Puts a cleaned profile onto the deck. */
export function applyProfileToDeck(deck: Deck, p: Profile): void {
	deck.profileName = p.name;
	deck.stage = { ...p.stage };
	deck.zones = cloneJson(p.zones);
	deck.fonts = { ...p.fonts };
	deck.lang = p.lang;
	const f: Rec = {};
	for (const k of ["pageNum", "date"] as const) {
		const v = footerOf(p[k]);
		if (v) f[k] = v;
	}
	normFooters(f);
	if (isObj(f.pageNum)) deck.pageNum = f.pageNum as unknown as Deck["pageNum"];
	if (isObj(f.date)) deck.date = f.date as unknown as Deck["date"];
	if (!isObj(p.docProps)) return;
	for (const k of INFO_KEYS) {
		const raw = p.docProps[k];
		const v = typeof raw === "string" ? raw.trim().slice(0, INFO_MAX) : "";
		if (v) deck[k] = v;
	}
}
