/* Package-level repairs after the export library has written the file. The library (3.12) is no
 * longer maintained; with several slides and notes its output makes PowerPoint ask to repair the
 * file and drop elements (upstream issue 1449). Each step says what it fixes. */
import type JSZip from "jszip";
import { px2emu, stagePresetOf } from "../model/constants";
import type { Deck, PageElement } from "../model/types";
import type { ChartExtras } from "./chart-axes";
import { patchChartFonts } from "./chart-fonts";
import type { LineSeriesStyle } from "./chart-xml";
import { injectHf } from "./footer";
import type { MathEnv } from "./math";
import { patchSlide } from "./slide";

export interface PackageContext {
	readonly deck: Deck;
	readonly lang: string;
	readonly now: Date;
	/** Name of the layout carrying the master elements, or null when the master is not a layout. */
	readonly masterName: string | null;
	readonly masterEls: readonly PageElement[];
	/** Master elements merged into a page (flattened master), or none. */
	readonly mastersOn: (pageIndex: number) => readonly PageElement[];
	readonly wroteNotes: boolean;
	/** Per-series styles of native line charts, by `page:elementId` (page 0 is the master). */
	readonly lineSeries: ReadonlyMap<string, readonly LineSeriesStyle[]>;
	/** What else is written into the parts of the native charts, by the same key. */
	readonly chartExtras?: ReadonlyMap<string, ChartExtras>;
	readonly isInternalMediaPath: (v: string) => boolean;
	readonly math: MathEnv;
}

const files = (zip: JSZip): string[] => Object.keys(zip.files);

async function readText(zip: JSZip, name: string): Promise<string> {
	const f = zip.file(name);
	return f ? f.async("string") : "";
}

/* sldSz exactly (the library's inch conversion is off by about 30 EMU): 1 px = 9525 EMU. type is
   written only for a standard size; on any other size it would contradict cx/cy.
   (1) notesMasterIdLst must come before sldIdLst (CT_Presentation); the library writes it after. */
function fixPresentation(pres: string, deck: Deck): string {
	const { w, h } = deck.stage;
	const pre = stagePresetOf(w, h);
	let s = pres.replace(/<p:sldSz[^>]*\/>/, `<p:sldSz cx="${px2emu(w)}" cy="${px2emu(h)}"${pre ? ` type="${pre.type}"` : ""}/>`);
	const nm = /<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/.exec(s);
	if (nm) {
		s = s.replace(nm[0], "");
		s = s.replace("</p:sldMasterIdLst>", "</p:sldMasterIdLst>" + nm[0]);
	}
	return s;
}

/* (2) Notes infrastructure: without any notes it is removed (the library's notes master holds
   malformed placeholders PowerPoint deletes when repairing); with notes the notes master gets a
   theme of its own (sharing the slide master's theme1 also triggers a repair). */
async function fixNotes(zip: JSZip, pres: string, hasNotes: boolean): Promise<string> {
	if (hasNotes) {
		zip.file("ppt/theme/theme2.xml", await readText(zip, "ppt/theme/theme1.xml"));
		const n = "ppt/notesMasters/_rels/notesMaster1.xml.rels";
		zip.file(n, (await readText(zip, n)).replace("theme/theme1.xml", "theme/theme2.xml"));
		return pres;
	}
	for (const n of files(zip)) if (/^ppt\/(notesMasters|notesSlides)\//.test(n)) zip.remove(n);
	zip.remove("ppt/notesMasters");
	zip.remove("ppt/notesSlides");
	const prels = "ppt/_rels/presentation.xml.rels";
	zip.file(prels, (await readText(zip, prels)).replace(/<Relationship[^>]*notesMaster[^>]*\/>/g, ""));
	for (const n of files(zip)) {
		if (!/^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(n)) continue;
		zip.file(n, (await readText(zip, n)).replace(/<Relationship[^>]*notesSlide[^>]*\/>/g, ""));
	}
	return pres.replace(/<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/, "");
}

/* (3) Empty scaffold folders. (4) Content types: Overrides of parts that do not exist (the library
   writes a phantom slide master per slide) and Defaults of unused extensions go; with notes, the
   notes theme gets its Override. */
async function fixContentTypes(zip: JSZip, hasNotes: boolean): Promise<void> {
	for (const d of ["ppt/charts", "ppt/embeddings", "ppt/media"]) if (!files(zip).some((n) => n.startsWith(d + "/") && !zip.files[n]?.dir)) zip.remove(d);
	let ct = await readText(zip, "[Content_Types].xml");
	if (hasNotes) ct = ct.replace("</Types>", '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>');
	ct = ct.replace(/<Override PartName="\/([^"]+)"[^>]*\/>\s*/g, (m, p: string) => (zip.file(p) ? m : ""));
	const usedExt = new Set(files(zip).filter((n) => !zip.files[n]?.dir).map((n) => (n.split(".").pop() ?? "").toLowerCase()));
	ct = ct.replace(/<Default Extension="([^"]+)"[^>]*\/>/g, (m, e: string) => (e === "rels" || usedExt.has(e.toLowerCase()) ? m : ""));
	zip.file("[Content_Types].xml", ct);
}

async function findMasterLayout(zip: JSZip, name: string | null): Promise<string | null> {
	if (!name) return null;
	for (const n of files(zip)) {
		if (!/^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n)) continue;
		if ((await readText(zip, n)).includes(`name="${name}"`)) return n;
	}
	return null;
}

export async function postProcess(zip: JSZip, pc: PackageContext): Promise<void> {
	let pres = fixPresentation(await readText(zip, "ppt/presentation.xml"), pc.deck);
	pres = await fixNotes(zip, pres, pc.wroteNotes);
	await fixContentTypes(zip, pc.wroteNotes);
	zip.file("ppt/presentation.xml", pres);
	// The master layout goes through the same slide fixes: adjust values, gradients, alt text, links
	// and fonts are all added there, or the master's rounded shapes and gradients would be lost.
	const masterLayout = await findMasterLayout(zip, pc.masterName);
	for (const name of files(zip)) {
		const isMst = name === masterLayout;
		const m = /^ppt\/slides\/slide(\d+)\.xml$/.exec(name);
		if (!isMst && !m) continue;
		const pageIndex = m ? Number(m[1]) - 1 : null;
		const page = pageIndex === null ? undefined : pc.deck.pages[pageIndex];
		const els = isMst ? pc.masterEls : page ? [...pc.mastersOn(pageIndex ?? 0), ...page.elements] : null;
		await patchSlide(zip, name, { pc, isMst, pageIndex, els, transition: isMst ? null : (page?.transition ?? null) });
	}
	for (const name of files(zip)) {
		if (/^ppt\/charts\/chart\d+\.xml$/.test(name)) zip.file(name, patchChartFonts(await readText(zip, name), pc.deck.fontMode, pc.deck.fonts));
	}
	await fixMasters(zip, pc, masterLayout);
}

/* Masters and layouts. Both fixes were found after a slide pasted into another deck kept its page
   number in the bottom-right corner (2026-08-04).
   (a) Layouts are marked as the "Blank" layout. The library writes <p:sldLayout preserve="1"> with
   no type, which means custom; PowerPoint pastes with the destination theme by matching layout
   types and, finding none, imports our layout and master instead (an extra master named DEFAULT),
   so the footer never moves. Blank exists in every theme. ⚠ The master-elements layout stays custom:
   it carries the logo and footer bar, which would disappear if it matched; that mode's footer does
   not follow either (flattening the master gives both).
   (b) Footer placeholders: positions in the master only, empty shells in the layouts, the shape of a
   template made with PowerPoint (its layouts have no xfrm or lstStyle on dt/ftr/sldNum). Positions
   in the layouts would override the master and moving the footer in PowerPoint's master would do
   nothing. Existing placeholders of the same type are removed first: a repeated type in one spTree
   is damage to PowerPoint. <p:hf> switches header and footer off (not made here); the rest is left
   to its default, as PowerPoint writes it. */
async function fixMasters(zip: JSZip, pc: PackageContext, masterLayout: string | null): Promise<void> {
	for (const name of files(zip)) {
		if (!/^ppt\/(slideMasters\/slideMaster|slideLayouts\/slideLayout)\d+\.xml$/.test(name)) continue;
		const isMaster = /slideMasters\/slideMaster/.test(name);
		let s = await readText(zip, name);
		if (!isMaster && name !== masterLayout) {
			s = s.replace(/<p:sldLayout\b(?![^>]*\stype=)/, '<p:sldLayout type="blank"');
			s = s.replace(/(<p:cSld[^>]*\bname=")[^"]*(")/, "$1Blank$2");
		}
		if (pc.deck.pageNum || pc.deck.date) {
			// <p:sp> never nests: "no <p:sp> in between" anchors the match at the nearest opening tag
			s = s.replace(/<p:sp>(?:(?!<p:sp>)[\s\S])*?<p:ph type="(?:sldNum|dt)"[\s\S]*?<\/p:sp>/g, "");
			s = injectHf(s, pc, !isMaster, null);
			if (isMaster) s = s.replace(/<p:hf\b[^>]*\/>/, '<p:hf hdr="0" ftr="0"/>');
		}
		zip.file(name, s);
	}
}
