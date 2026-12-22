/* Which hyperlinks a deck may carry. A link target is only ever drawn as a tooltip and written to
 * the exported file, where it is just a string; it is opened by whatever the deck is opened with.
 * PowerPoint takes any address a person types (an address, a mail box, a phone number, a file on this
 * computer or another one, any protocol), so the deck does too, and refuses only the three protocols
 * that are scripts or inline documents (`javascript:`, `vbscript:`, `data:`) because a viewer that
 * turns a link into a web page would run them. That is the whole rule (isSafeUrl); every entrance
 * (opening, panel, paste, JSON editor, export) calls it.
 *
 * classifyUrl names the kind of an address more finely so the person can be reminded of the kinds
 * that deserve a look before the deck is sent on: the address of a file on another computer
 * (`network`, Windows may sign in to it by itself) and a protocol other than http, https, mailto and
 * tel (`unusual`). Those two are kept; only `blocked` is refused. */
import type { PageElement } from "./types";
import { arr, isObj, own, type Rec } from "./util";

/** blocked: refused. network: another computer's file. unusual: a protocol besides http, https,
 *  mailto, tel (a file: on this computer included). ok: everything else that is kept (web address,
 *  mail box, phone number, jump to a page, a path on this computer). */
export type LinkClass = "blocked" | "network" | "unusual" | "ok";

const BLOCKED_SCHEMES: Readonly<Record<string, true>> = { javascript: true, vbscript: true, data: true };
const COMMON_SCHEMES: Readonly<Record<string, true>> = { http: true, https: true, mailto: true, tel: true };

/** Zero-width and direction marks, line and paragraph separators, the byte order mark. */
const invisible = (code: number): boolean => code === 0xad || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0x2060 && code <= 0x2064) || code === 0xfeff;
const NAMED: Readonly<Record<string, string>> = { colon: ":", tab: "\t", newline: "\n" };

/** The address as an HTML attribute would read it: numeric references (with or without the closing
 *  semicolon) and the few named ones that can spell a scheme. Only used to read the address; the
 *  address itself is never rewritten. */
function decodeEntities(url: string): string {
	return url
		.replace(/&#(x[0-9a-f]+|[0-9]+);?/gi, (_m, n: string) => {
			const code = /^x/i.test(n) ? parseInt(n.slice(1), 16) : parseInt(n, 10);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
		})
		.replace(/&(colon|tab|newline);/gi, (_m, n: string) => NAMED[n.toLowerCase()] ?? "");
}

/** Control characters, spaces and the invisible marks removed: browsers ignore them anywhere before
 *  the colon (`java\tscript:`), and Windows ignores them around a path. */
const squeeze = (text: string): string =>
	Array.from(text)
		.filter((c) => c.charCodeAt(0) > 0x20 && (c.charCodeAt(0) < 0x7f || c.charCodeAt(0) > 0x9f) && !invisible(c.charCodeAt(0)))
		.join("");

/** Every `%xx` that spells an ASCII character, undone once. Only ASCII matters here (the characters
 *  that make a scheme, a slash or a drive), so a sequence of a longer character is left as it is and
 *  an address that is not valid percent-encoding as a whole (`%5C%5Cserver%`) is still read as far
 *  as it goes instead of being taken as written. */
const unescapeAscii = (text: string): string => text.replace(/%([0-7][0-9a-f])/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));

/** The address as the system that opens it would see it, for reading only: references resolved,
 *  invisible characters removed, `%xx` undone once, invisible characters removed again (the
 *  decoding can spell a tab). */
const reading = (url: string): string => squeeze(unescapeAscii(squeeze(decodeEntities(url))));

const isSlash = (c: string | undefined): boolean => c === "\\" || c === "/";

/** What a `file:` address points at: another computer when it names a host (not empty, not
 *  `localhost`, not a drive letter) or when the path itself starts with two slashes (the address of
 *  `file:////server/share`); a file here otherwise. Windows reads a backslash as a slash in it. */
function fileClass(address: string): LinkClass {
	const rest = address.slice("file:".length).replace(/\\/g, "/");
	if (!rest.startsWith("//")) return "unusual";
	const after = rest.slice(2);
	const hostEnd = after.search(/[/?#]/);
	const host = hostEnd < 0 ? after : after.slice(0, hostEnd);
	if (host === "") return after.startsWith("//") ? "network" : "unusual";
	if (host.toLowerCase() === "localhost" || /^[a-z][:|]$/i.test(host)) return "unusual";
	return "network";
}

/** The kind of an address (see LinkClass). Character references and `%xx` are resolved once, and
 *  control and invisible characters removed, before it is read, so a spelling that hides a script
 *  protocol or a network path from a reader of the raw text does not. */
export function classifyUrl(url: string): LinkClass {
	const bare = reading(url);
	// Two slashes of either kind at the start: the address of a file on another computer (`\\server\x`,
	// `//server/x`, and the device forms `\\?\UNC\`, `\\.\`).
	if (isSlash(bare[0]) && isSlash(bare[1])) return "network";
	// A drive letter and a slash is a path on this computer, not a protocol named `c`.
	if (/^[a-z]:[\\/]/i.test(bare)) return "ok";
	const m = /^([a-z][a-z0-9+.-]*):/i.exec(bare);
	if (!m) return "ok";
	const scheme = (m[1] ?? "").toLowerCase();
	if (own(BLOCKED_SCHEMES, scheme)) return "blocked";
	if (scheme === "file") return fileClass(bare);
	return own(COMMON_SCHEMES, scheme) ? "ok" : "unusual";
}

/** False only for a script or inline-document address (`javascript:`, `vbscript:`, `data:`), which a
 *  deck never keeps. Everything else is kept as written, whatever classifyUrl calls it. */
export function isSafeUrl(url: string): boolean {
	return classifyUrl(url) !== "blocked";
}

function runsOf(owner: unknown): Rec[] {
	return isObj(owner) ? arr(owner.runs).filter(isObj) : [];
}

/** Every place of an element that can carry a link, with a key that names the place inside the
 *  element: "" is the element itself, "p0.1" the second run of the first paragraph, "c0.1.2" the third
 *  run of the cell in row 0, column 1. The key only means something for the element as it is. */
export function linkHolders(el: Rec): { key: string; holder: Rec }[] {
	const out = [{ key: "", holder: el }];
	arr(el.paras).forEach((para, i) => runsOf(para).forEach((run, j) => out.push({ key: `p${String(i)}.${String(j)}`, holder: run })));
	arr(el.cells).forEach((row, r) => arr(row).forEach((cell, c) => runsOf(cell).forEach((run, j) => out.push({ key: `c${String(r)}.${String(c)}.${String(j)}`, holder: run }))));
	return out;
}

/** The address of the holder's link, or undefined when it has none (a jump to a page has no address). */
export function urlOf(holder: Rec): string | undefined {
	const link = holder.link;
	return isObj(link) && typeof link.url === "string" ? link.url : undefined;
}

/** Removes unsafe links from normalized elements, in place: the element's own link, the runs of
 *  its paragraphs and the runs of its table cells. Returns how many were removed; `found` gets the
 *  address of each one, in order. */
export function stripUnsafeLinks(els: readonly PageElement[], found?: string[]): number {
	let removed = 0;
	for (const el of els as unknown as Rec[]) {
		for (const { holder } of linkHolders(el)) {
			const url = urlOf(holder);
			if (url === undefined || isSafeUrl(url)) continue;
			delete holder.link;
			removed++;
			found?.push(url);
		}
	}
	return removed;
}
