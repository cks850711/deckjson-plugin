/* String-level fixes to the XML the export library writes. Each one is a known defect of the
 * library (3.12, no longer maintained) or something it cannot express; the reasons are next to
 * each function. All of them work on one part (a slide or layout) as text. */
import { OOX_DEG } from "../model/geom-types";
import { TRANSITIONS } from "../model/constants";
import type { Fonts, Gradient, Transition } from "../model/types";
import { own } from "../model/util";

export const xmlAttr = (s: unknown): string => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Escapes an element id for use inside a RegExp. */
export const reEsc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** <a:gradFill>: stop positions in 1/1000 %, angle in 1/60000 degree (0 = left to right). */
export function gradXml(g: Gradient): string {
	const gs = g.stops.map((s) => `<a:gs pos="${Math.round(s.pos * 1000)}"><a:srgbClr val="${s.color}"/></a:gs>`).join("");
	const dir = g.type === "radial" ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>' : `<a:lin ang="${Math.round(g.angle * OOX_DEG)}" scaled="0"/>`;
	return `<a:gradFill rotWithShape="1"><a:gsLst>${gs}</a:gsLst>${dir}</a:gradFill>`;
}

const MORPH_OPTIONS: Readonly<Record<string, true>> = { byObject: true, byWord: true, byChar: true };
const SIMPLE_TRANSITIONS: Readonly<Record<string, string>> = { fade: "<p:fade/>", push: '<p:push dir="u"/>', wipe: '<p:wipe dir="l"/>' };

/** The page transition. Morph needs PowerPoint 2019 and falls back to a fade elsewhere. */
export function transitionXml(tr: Transition | null | undefined): string {
	if (!tr || !own(TRANSITIONS, tr.type)) return "";
	if (tr.type === "morph") {
		const dur = Math.max(100, Math.min(10000, Math.round(tr.dur || 600)));
		const opt = own(MORPH_OPTIONS, tr.option) ? String(tr.option) : "byObject";
		return (
			'<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
			'<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
			`<p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="slow" p14:dur="${dur}"><p159:morph option="${opt}"/></p:transition>` +
			'</mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>'
		);
	}
	return `<p:transition spd="med">${own(SIMPLE_TRANSITIONS, tr.type) ?? ""}</p:transition>`;
}

/* The library sizes a table's graphicFrame from its own guess; PowerPoint expects the sum of the
   grid columns and rows. */
export function fixTableFrames(s: string): string {
	return s.replace(/<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/g, (blk) => {
		if (!blk.includes("<a:tbl>")) return blk;
		const cx = [...blk.matchAll(/<a:gridCol w="(\d+)"/g)].reduce((a, m) => a + Number(m[1]), 0);
		const cy = [...blk.matchAll(/<a:tr h="(\d+)"/g)].reduce((a, m) => a + Number(m[1]), 0);
		if (!cx || !cy) return blk;
		return blk.replace(/<a:ext cx="\d+" cy="\d+"\/>/, `<a:ext cx="${cx}" cy="${cy}"/>`);
	});
}

/* The library writes <a:pPr> once per run, not once per paragraph (only an empty one is dropped),
   and every run here carries an alignment, so a paragraph with mixed styles gets several. The schema
   allows one, as the first child; PowerPoint asks to repair the file. The first one already holds
   the paragraph's settings (they ride on its first run), so the rest are removed. */
export function dedupeParaProps(s: string): string {
	return s.replace(/<a:p>[\s\S]*?<\/a:p>/g, (blk) => {
		let first = true;
		return blk.replace(/<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>|<a:pPr\b[^>]*\/>/g, (m) => {
			if (first) {
				first = false;
				return m;
			}
			return "";
		});
	});
}

/* Repeated shape ids on one slide make PowerPoint call the file damaged. Repeats get new numbers
   above the highest id, found before any is handed out so a new number never meets a later one. */
export function dedupeShapeIds(s: string): string {
	const all = [...s.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => Number(m[1]));
	let mx = all.length ? Math.max(...all) : 0;
	const used = new Set<number>();
	return s.replace(/<p:cNvPr id="(\d+)"/g, (m, d: string) => {
		const n = Number(d);
		if (!used.has(n)) {
			used.add(n);
			return m;
		}
		const nn = ++mx;
		used.add(nn);
		return `<p:cNvPr id="${nn}"`;
	});
}

/* Fonts: every run property gets latin, ea and cs explicitly (runs are not split by script) and the
   deck language. Locked mode writes the deck fonts; inherit mode writes theme slot references, so a
   slide pasted into another deck takes that deck's fonts. A run with its own font face (the library
   already wrote it as latin) keeps that face in all three slots.
   ⚠ Paired tags first, then self-closing ones: the other order would add the fonts a second time to
   the paired tags the first pass creates, a schema error PowerPoint repairs. */
export function patchFonts(xml: string, latinFont: string, mode: string, F: Fonts, lang: string): string {
	const mk = mode === "inherit" ? '<a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/>' : `<a:latin typeface="${latinFont}"/><a:ea typeface="${F.ea}"/><a:cs typeface="${latinFont}"/>`;
	const fixA = (a: string): string => ` lang="${lang || "en-US"}"` + a.replace(/\s+lang="[^"]*"/g, "");
	const strip = (s: string): string => s.replace(/<a:(latin|ea|cs)\b[^>]*\/>/g, "");
	const pick = (inner: string): string => {
		const m = /<a:latin typeface="([^"]+)"[^>]*\/>/.exec(inner);
		return m ? `<a:latin typeface="${m[1]}"/><a:ea typeface="${m[1]}"/><a:cs typeface="${m[1]}"/>` : mk;
	};
	const s = xml.replace(/<a:(rPr|endParaRPr|defRPr)((?:\s+[-\w:]+="[^"]*")*)\s*>([\s\S]*?)<\/a:\1>/g, (_m, t: string, at: string, inner: string) => `<a:${t}${fixA(at)}>${strip(inner)}${pick(inner)}</a:${t}>`);
	return s.replace(/<a:(rPr|endParaRPr|defRPr)((?:\s+[-\w:]+="[^"]*")*)\s*\/>/g, (_m, t: string, at: string) => `<a:${t}${fixA(at)}>${mk}</a:${t}>`);
}

/** Fonts for a whole part: table frames take the table Latin font, everything else the Latin font. */
export function patchPartFonts(s: string, mode: string, F: Fonts, lang: string): string {
	return s
		.split(/(<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>)/g)
		.map((seg) => {
			const isTbl = seg.startsWith("<p:graphicFrame>") && seg.includes("<a:tbl>");
			return patchFonts(seg, isTbl ? F.tableLatin : F.latin, mode, F, lang);
		})
		.join("");
}
