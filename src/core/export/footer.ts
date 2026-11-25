/* Footer placeholders (slide number sldNum, date dt), written here instead of with the library's
 * slide.slideNumber: that writes its own <a:xfrm> and idx="4294967295" ("no layout index"), so the
 * placeholder never inherits the layout's position and stays put when pasted into another master.
 * The library has no date placeholder at all.
 *
 * Two outputs, on the same switch as the fonts:
 *   locked  -> the slide carries position, size, color and alignment; it looks the same anywhere
 *   inherit -> the slide carries an empty shell (<p:spPr/>, no xfrm, no size), and position and style
 *              come from its layout, so a slide pasted into another deck follows that deck's footer
 * An inherit-mode file still opens correctly on its own because the full version is also written
 * into the master (see the master post-processing): slide -> layout -> master.
 *
 * idx follows PowerPoint's layout convention (dt 10, ftr 11, sldNum 12; masters use 2/3/4). In a
 * template made with PowerPoint, master and layouts use different idx and inheritance still works:
 * these placeholders match mainly by type. */
import { dateBox, dateText, pageNumBox, px2emu, type FooterBox } from "../model/constants";
import type { Deck, PageNumberSettings } from "../model/types";
import { xmlAttr } from "./xml";

const KINDS = {
	sldNum: { sz: "quarter", idx: 12, name: "Slide Number Placeholder", fld: "slidenum", guid: "{F7021451-1387-4CA6-816F-3879F97B5CBC}" },
	dt: { sz: "half", idx: 10, name: "Date Placeholder", fld: "datetime1", guid: "{5D2C1B0A-9E44-4F27-B6D3-2A8E7C914B60}" },
} as const;
const ALIGN: Readonly<Record<string, string>> = { left: "l", center: "ctr", right: "r" };

interface HfOptions {
	readonly id: number;
	readonly text: string;
	readonly lang: string;
	readonly inherit: boolean;
	readonly box: FooterBox;
	/** A fixed date is a plain run; otherwise a field PowerPoint updates when opening or showing. */
	readonly fixed?: boolean;
}

export function hfSpXml(kind: keyof typeof KINDS, o: HfOptions): string {
	const K = KINDS[kind];
	const lang = o.lang || "en-US";
	const body = o.fixed ? `<a:r><a:rPr lang="${lang}"/><a:t>${xmlAttr(o.text)}</a:t></a:r>` : `<a:fld id="${K.guid}" type="${K.fld}"><a:rPr lang="${lang}"/><a:t>${xmlAttr(o.text)}</a:t></a:fld>`;
	const nv = `<p:nvSpPr><p:cNvPr id="${o.id}" name="${K.name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` + `<p:nvPr><p:ph type="${kind}" sz="${K.sz}" idx="${K.idx}"/></p:nvPr></p:nvSpPr>`;
	// ⚠ The shell must not carry a single coordinate or size, or it no longer inherits
	if (o.inherit) return `<p:sp>${nv}<p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>` + `<a:p>${body}<a:endParaRPr lang="${lang}"/></a:p></p:txBody></p:sp>`;
	const b = o.box;
	const al = ALIGN[b.align] || "r";
	return (
		`<p:sp>${nv}<p:spPr><a:xfrm><a:off x="${px2emu(b.x)}" y="${px2emu(b.y)}"/>` +
		`<a:ext cx="${px2emu(b.w)}" cy="${px2emu(b.h)}"/></a:xfrm>` +
		`<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
		`<p:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/>` +
		`<a:lstStyle><a:lvl1pPr algn="${al}"><a:defRPr sz="${Math.round(b.sizePt * 100)}">` +
		`<a:solidFill><a:srgbClr val="${b.color.toUpperCase()}"/></a:solidFill></a:defRPr></a:lvl1pPr></a:lstStyle>` +
		`<a:p><a:pPr algn="${al}"/>${body}<a:endParaRPr lang="${lang}"/></a:p></p:txBody></p:sp>`
	);
}

export interface HfContext {
	readonly deck: Deck;
	readonly now: Date;
	readonly lang: string;
}

/* Adds the two placeholders to a spTree. `pageIdx` is null for masters and layouts, which have no
   page and always get both. Ids continue from the highest existing one; the id dedupe that runs
   afterwards catches anything left. */
export function injectHf(xml: string, c: HfContext, inherit: boolean, pageIdx: number | null): string {
	const D = c.deck;
	const add: string[] = [];
	let id = Math.max(0, ...[...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => Number(m[1])));
	const skip = (s: PageNumberSettings): boolean => pageIdx !== null && !!s.skipFirst && pageIdx === 0;
	if (D.pageNum && !skip(D.pageNum)) add.push(hfSpXml("sldNum", { box: pageNumBox(D), text: pageIdx !== null ? String(pageIdx + 1) : "‹#›", lang: c.lang, id: ++id, inherit }));
	if (D.date && !skip(D.date)) add.push(hfSpXml("dt", { box: dateBox(D), text: dateText(D, c.now, c.lang), fixed: D.date.fmt === "fixed", lang: c.lang, id: ++id, inherit }));
	return add.length ? xml.replace("</p:spTree>", add.join("") + "</p:spTree>") : xml;
}
