/* Environment settings (stage size, reserved zones, fonts, language). A deck carries its own copy
 * so that pasting its JSON into an AI prompt keeps the settings. Reading and writing the user's
 * stored profile is the shell's job; this file only cleans values. */
import { DEFAULT_STAGE, FALLBACK_FONTS, FALLBACK_LANG } from "./constants";
import type { Fonts, StageSize, Zone } from "./types";
import { cloneJson, isObj, num, str, type Rec } from "./util";

/** Values that depend on the machine or the UI language; the shell supplies them. */
export interface ProfileDefaults {
	/** First installed CJK font (the shell measures it). */
	eaFont: string;
	/** BCP 47 language of the environment. */
	lang: string;
	/** Profile name when none is given. */
	untitledProfile: string;
	/** Name of a reserved zone without one. */
	zone: string;
	/** Name of the built-in profile. */
	defaultProfile: string;
}

export const FALLBACK_PROFILE_DEFAULTS: Readonly<ProfileDefaults> = {
	eaFont: FALLBACK_FONTS.ea,
	lang: FALLBACK_LANG,
	untitledProfile: "Untitled profile",
	zone: "Reserved zone",
	defaultProfile: "Default",
};

export interface Profile {
	format: "deckjson-profile";
	version: 1;
	name: string;
	stage: StageSize;
	zones: Zone[];
	fonts: Fonts;
	lang: string;
	pageNum?: unknown;
	date?: unknown;
	docProps?: unknown;
}

const LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** Whether `v` is a language tag the deck accepts (zh-TW, en-US, zh-Hant-TW). */
export const isLangTag = (v: string): boolean => LANG_RE.test(v);

/** Zones a deck or profile keeps. */
export const MAX_ZONES = 12;

export function defaultProfile(env: Readonly<ProfileDefaults>): Profile {
	return {
		format: "deckjson-profile",
		version: 1,
		name: env.defaultProfile,
		stage: { ...DEFAULT_STAGE },
		zones: [],
		fonts: { ea: env.eaFont, latin: FALLBACK_FONTS.latin, tableLatin: FALLBACK_FONTS.tableLatin },
		lang: LANG_RE.test(env.lang) ? env.lang : FALLBACK_LANG,
	};
}

/** Reserved zones: only valid rectangles, at most 12 (stops hand-edited JSON from flooding the canvas). */
export function normZones(v: unknown, zoneName: string): Zone[] {
	if (!Array.isArray(v)) return [];
	const out: Zone[] = [];
	for (const z of (v as unknown[]).slice(0, MAX_ZONES)) {
		if (!isObj(z)) continue;
		const x = Math.round(num(z.x)) || 0;
		const y = Math.round(num(z.y)) || 0;
		const w = Math.round(num(z.w));
		const h = Math.round(num(z.h));
		if (!(isFinite(w) && w > 0 && isFinite(h) && h > 0)) continue;
		out.push({ name: str(z.name || zoneName).slice(0, 20), x, y, w: Math.min(4000, w), h: Math.min(4000, h) });
	}
	return out;
}

/** Cleans a hand-edited or foreign profile; bad values are clamped or replaced by defaults. */
export function normProfile(p: unknown, env: Readonly<ProfileDefaults>): Profile {
	const d = defaultProfile(env);
	if (!isObj(p)) return d;
	const stage: Rec = isObj(p.stage) ? p.stage : {};
	const fonts: Rec = isObj(p.fonts) ? p.fonts : {};
	const w = Math.round(num(stage.w));
	const h = Math.round(num(stage.h));
	const fontOf = (k: keyof Fonts): string => str(fonts[k] || "").trim() || d.fonts[k];
	const o: Profile = {
		format: "deckjson-profile",
		version: 1,
		name: str(p.name || env.untitledProfile).slice(0, 40),
		stage: { w: isFinite(w) && w >= 160 && w <= 4000 ? w : d.stage.w, h: isFinite(h) && h >= 120 && h <= 4000 ? h : d.stage.h },
		zones: normZones(p.zones, env.zone),
		fonts: { ea: fontOf("ea"), latin: fontOf("latin"), tableLatin: fontOf("tableLatin") },
		lang: LANG_RE.test(str(p.lang || "")) ? str(p.lang) : d.lang,
	};
	for (const k of ["pageNum", "date", "docProps"] as const) if (isObj(p[k])) o[k] = cloneJson(p[k]);
	return o;
}
