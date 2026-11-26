/* Equations: KaTeX's MathML -> OMML (the m: namespace PowerPoint and Word use). Only MathML as KaTeX
 * writes it is handled: its structure is fixed and fully marked (\left gives fence="true", \hat gives
 * accent="true"), so this is not a general MathML converter.
 *
 * Written here because Word's mathml2omml.xsl may not be redistributed and the npm converter is
 * LGPL; both also turn brackets into plain characters that do not stretch (no m:d).
 *
 * Three rules that are easy to get wrong:
 * - What follows a large operator (sum, integral) goes into m:nary's m:e, up to the next relation
 *   or plus/minus sign; otherwise PowerPoint leaves a gap and LibreOffice draws an empty box.
 * - \left( ... \right) is an mrow whose first and last children are fences: it becomes m:d, and
 *   \middle| becomes its separator.
 * - Upright and italic are m:sty / m:nor; the run's a:rPr never says italic (that would override
 *   \text's upright style).
 * An element it does not know falls back to linear text, recorded in `warnings`; the equation as a
 * whole never fails. */

import { xmlAttr } from "./xml";

const NARY = new Set([..."∑∏∐∫∬∭∮∯∰⋃⋂⋁⋀⨁⨂⨀⨄⨆"]);
const STOP = new Set([..."=≠<>≤≥≈≡∼≃≅∝→←↔⇒⇐⇔∈∉∋⊂⊃⊆⊇+−-±∓,;"]);
// KaTeX accent characters -> the combining characters m:acc uses (Word stores combining ones too)
const ACC: Readonly<Record<string, string>> = {
	"^": "̂", "~": "̃", "ˉ": "̄", "¯": "̄", "˙": "̇", "¨": "̈", "´": "́",
	"`": "̀", "˘": "̆", "ˇ": "̌", "→": "⃗", "⃗": "⃗", "←": "⃖", "˚": "̊",
};
const BAR = new Set(["‾", "¯", "ˉ", "_", "―"]);
const BRACE = new Set(["⏞", "⏟", "⏜", "⏝", "⎴", "⎵"]);
// mathvariant -> [m:sty, m:scr]
const VARIANT: Readonly<Record<string, readonly string[]>> = {
	normal: ["p"], bold: ["b"], italic: ["i"], "bold-italic": ["bi"],
	"double-struck": ["p", "double-struck"], script: ["p", "script"], "bold-script": ["b", "script"],
	fraktur: ["p", "fraktur"], "bold-fraktur": ["b", "fraktur"], "sans-serif": ["p", "sans-serif"],
	"bold-sans-serif": ["b", "sans-serif"], "sans-serif-italic": ["i", "sans-serif"], monospace: ["p", "monospace"],
};
const SUB_LOC: Readonly<Record<string, string>> = { msub: "subSup", msup: "subSup", msubsup: "subSup", munder: "undOvr", mover: "undOvr", munderover: "undOvr" };

// Used in attribute values (m:val="...") as well as in m:t, so quotes are escaped too
const esc = xmlAttr;
const own = <T>(t: Readonly<Record<string, T>>, k: string | null): T | undefined => (k !== null && Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined);

interface Nary {
	chr: string;
	loc: string;
	lo?: Element | null;
	hi?: Element | null;
}

/** One conversion: the a:rPr every m:r carries, and the warnings collected on the way. */
class Converter {
	readonly warnings: string[] = [];
	private readonly ctrl: string;

	constructor(private readonly rp: string) {
		this.ctrl = rp ? `<m:ctrlPr>${rp}</m:ctrlPr>` : "";
	}

	kids(n: Element): Element[] {
		return Array.from(n.children).filter((c) => c.localName !== "annotation" && c.localName !== "annotation-xml");
	}

	// Function application and invisible times: PowerPoint draws them as boxes
	txt(n: Element): string {
		return (n.textContent || "").replace(/[⁡-⁤]/g, "");
	}

	isMo(n: Element | undefined, ch?: string): boolean {
		if (!n || n.localName !== "mo") return false;
		return ch === undefined || (ch === "⁡" ? n.textContent || "" : this.txt(n)).trim() === ch;
	}

	isFence(n: Element | undefined): boolean {
		return this.isMo(n) && n?.getAttribute("fence") === "true";
	}

	run(t: string, sty?: string | null, scr?: string | null, nor?: boolean): string {
		if (!t) return "";
		const mr = nor ? "<m:rPr><m:nor/></m:rPr>" : sty || scr ? `<m:rPr>${scr ? `<m:scr m:val="${scr}"/>` : ""}${sty ? `<m:sty m:val="${sty}"/>` : ""}</m:rPr>` : "";
		const sp = /^\s|\s$/.test(t) ? ' xml:space="preserve"' : "";
		return `<m:r>${mr}${this.rp}<m:t${sp}>${esc(t)}</m:t></m:r>`;
	}

	e(x: string): string {
		return `<m:e>${x}</m:e>`;
	}

	pr(tag: string, inner = ""): string {
		return `<m:${tag}>${inner}${this.ctrl}</m:${tag}>`;
	}

	linear(n: Element, why: string): string {
		this.warnings.push(why);
		return this.run(this.txt(n), "p");
	}

	/** A large operator, either alone or as the base of a sub/superscript. */
	naryOf(n: Element | undefined): Nary | null {
		if (!n) return null;
		if (n.localName === "mo" && NARY.has(this.txt(n).trim())) return { chr: this.txt(n).trim(), loc: "undOvr" };
		const k = this.kids(n);
		const loc = own(SUB_LOC, n.localName);
		const base = k[0];
		if (!loc || !base || base.localName !== "mo" || !NARY.has(this.txt(base).trim())) return null;
		const t = n.localName;
		const lo = /sub|under/.test(t) ? k[1] : null;
		const hi = t === "msup" || t === "mover" ? k[1] : t === "msubsup" || t === "munderover" ? k[2] : null;
		return { chr: this.txt(base).trim(), loc, lo, hi };
	}

	naryXml(nr: Nary, body: string): string {
		const hide = (nr.lo ? "" : '<m:subHide m:val="on"/>') + (nr.hi ? "" : '<m:supHide m:val="on"/>');
		return (
			`<m:nary>${this.pr("naryPr", `<m:chr m:val="${esc(nr.chr)}"/><m:limLoc m:val="${nr.loc}"/>${hide}`)}` +
			`<m:sub>${nr.lo ? this.conv(nr.lo) : ""}</m:sub><m:sup>${nr.hi ? this.conv(nr.hi) : ""}</m:sup>${this.e(body)}</m:nary>`
		);
	}

	/** \left ... \middle ... \right. m:d takes one separator; like Word, only the first is kept. */
	fenced(ns: Element[]): string {
		const first = ns[0] as Element;
		const last = ns[ns.length - 1] as Element;
		const closed = this.isFence(last);
		const inner = ns.slice(1, closed ? -1 : undefined);
		const items: string[] = [];
		let seps: string[] = [];
		let cur: Element[] = [];
		for (const n of inner) {
			if (this.isFence(n)) {
				items.push(this.seq(cur));
				seps.push(this.txt(n).trim());
				cur = [];
			} else cur.push(n);
		}
		items.push(this.seq(cur));
		seps = seps.slice(0, 1);
		const open = this.txt(first).trim();
		const close = closed ? this.txt(last).trim() : "";
		const dPr = `<m:begChr m:val="${esc(open)}"/>${seps.map((s) => `<m:sepChr m:val="${esc(s)}"/>`).join("")}<m:endChr m:val="${esc(close)}"/>`;
		return `<m:d>${this.pr("dPr", dPr)}${items.map((x) => this.e(x)).join("")}</m:d>`;
	}

	/** A list of siblings: fence groups, large operators taking their operand, the rest one by one. */
	seq(list: Element[]): string {
		const ns = list.filter((n) => n.localName !== "annotation");
		if (ns.length >= 2 && this.isFence(ns[0])) return this.fenced(ns);
		let out = "";
		for (let i = 0; i < ns.length; i++) {
			const n = ns[i] as Element;
			const arg = ns[i + 2];
			/* \sin x: KaTeX puts an invisible U+2061 after the name, and txt() drops it, gluing name and
			   argument into "sinx". m:func keeps a space between them. Not needed when the argument starts
			   with "(" (tan(x) reads fine). */
			if (this.isMo(ns[i + 1], "⁡") && arg && !this.isMo(arg, "(")) {
				out += `<m:func>${this.pr("funcPr")}<m:fName>${this.conv(n)}</m:fName>${this.e(this.conv(arg))}</m:func>`;
				i += 2;
				continue;
			}
			const nr = this.naryOf(n);
			if (nr) {
				let k = i + 1;
				while (k < ns.length && !(ns[k]?.localName === "mo" && STOP.has(this.txt(ns[k] as Element).trim()))) k++;
				out += this.naryXml(nr, this.seq(ns.slice(i + 1, k)));
				i = k - 1;
				continue;
			}
			out += this.conv(n);
		}
		return out;
	}

	conv(n: Element): string {
		return this.leaf(n) ?? this.layout(n) ?? this.script(n) ?? this.other(n);
	}

	leaf(n: Element): string | null {
		const t = n.localName;
		const v = n.getAttribute("mathvariant");
		const variant = own(VARIANT, v);
		if (t === "mi") {
			const s = this.txt(n);
			if (variant) return this.run(s, variant[0], variant[1]);
			return this.run(s, [...s].length > 1 ? "p" : null); // multi-letter names (sin, lim) are upright
		}
		if (t === "mn") return this.run(this.txt(n));
		if (t === "mo") return this.run(this.txt(n), variant ? variant[0] : "p");
		if (t === "mtext") return this.run(this.txt(n), null, null, true);
		if (t === "ms") return this.run(`"${this.txt(n)}"`, null, null, true);
		if (t === "mspace") {
			const w = parseFloat(n.getAttribute("width") || "0"); // KaTeX always writes em
			if (!(w > 0)) return "";
			const em = Math.floor(w);
			const rest = w - em;
			return this.run("\u2003".repeat(em) + (rest >= 0.25 ? "\u2004" : rest >= 0.15 ? "\u2009" : rest > 0.05 ? "\u200A" : ""), null, null, true);
		}
		if (t === "mphantom") return "";
		return null;
	}

	layout(n: Element): string | null {
		const k = this.kids(n);
		const c = (i: number): string => (k[i] ? this.conv(k[i]) : "");
		switch (n.localName) {
			case "math": case "semantics": case "mrow": case "mstyle": case "mpadded": case "mtd":
				return this.seq(k);
			case "mfrac": {
				const noBar = /^0(\.0*)?(px|em|pt)?$/.test(n.getAttribute("linethickness") || "");
				return `<m:f>${this.pr("fPr", noBar ? '<m:type m:val="noBar"/>' : "")}<m:num>${c(0)}</m:num><m:den>${c(1)}</m:den></m:f>`;
			}
			case "msqrt": return `<m:rad>${this.pr("radPr", '<m:degHide m:val="on"/>')}<m:deg/>${this.e(this.seq(k))}</m:rad>`;
			case "mroot": return `<m:rad>${this.pr("radPr")}<m:deg>${c(1)}</m:deg>${this.e(c(0))}</m:rad>`;
			case "mtable": return this.table(n, k);
			case "menclose":
				if ((n.getAttribute("notation") || "").split(/\s+/).includes("box")) return `<m:borderBox>${this.pr("borderBoxPr")}${this.e(this.seq(k))}</m:borderBox>`;
				this.warnings.push(`menclose notation="${n.getAttribute("notation")}" is drawn without its marks`);
				return this.seq(k);
			default:
				return null;
		}
	}

	script(n: Element): string | null {
		const k = this.kids(n);
		const c = (i: number): string => (k[i] ? this.conv(k[i]) : "");
		switch (n.localName) {
			case "msup": return `<m:sSup>${this.pr("sSupPr")}${this.e(c(0))}<m:sup>${c(1)}</m:sup></m:sSup>`;
			case "msub": return `<m:sSub>${this.pr("sSubPr")}${this.e(c(0))}<m:sub>${c(1)}</m:sub></m:sSub>`;
			case "msubsup": return `<m:sSubSup>${this.pr("sSubSupPr")}${this.e(c(0))}<m:sub>${c(1)}</m:sub><m:sup>${c(2)}</m:sup></m:sSubSup>`;
			case "mover": case "munder": return this.overUnder(n, k);
			case "munderover": {
				const low = `<m:limLow>${this.pr("limLowPr")}${this.e(c(0))}<m:lim>${c(1)}</m:lim></m:limLow>`;
				return `<m:limUpp>${this.pr("limUppPr")}${this.e(low)}<m:lim>${c(2)}</m:lim></m:limUpp>`;
			}
			default:
				return null;
		}
	}

	overUnder(n: Element, k: Element[]): string {
		const top = n.localName === "mover";
		const mark = k[1];
		const ch = mark && mark.localName === "mo" ? this.txt(mark).trim() : null;
		const base = this.e(k[0] ? this.conv(k[0]) : "");
		const pos = `<m:pos m:val="${top ? "top" : "bot"}"/>`;
		if (ch !== null && BAR.has(ch) && (n.getAttribute(top ? "accent" : "accentunder") === "true" || mark?.getAttribute("stretchy") === "true")) return `<m:bar>${this.pr("barPr", pos)}${base}</m:bar>`;
		if (ch !== null && BRACE.has(ch)) return `<m:groupChr>${this.pr("groupChrPr", `<m:chr m:val="${esc(ch)}"/>${pos}<m:vertJc m:val="${top ? "bot" : "top"}"/>`)}${base}</m:groupChr>`;
		if (top && ch !== null && n.getAttribute("accent") === "true" && [...ch].length === 1) return `<m:acc>${this.pr("accPr", `<m:chr m:val="${esc(own(ACC, ch) || ch)}"/>`)}${base}</m:acc>`;
		const tag = top ? "limUpp" : "limLow";
		return `<m:${tag}>${this.pr(`${tag}Pr`)}${base}<m:lim>${mark ? this.conv(mark) : ""}</m:lim></m:${tag}>`;
	}

	table(n: Element, k: Element[]): string {
		const rows = k.filter((r) => r.localName === "mtr" || r.localName === "mlabeledtr");
		const cols = Math.max(1, ...rows.map((r) => this.kids(r).length));
		const al = (n.getAttribute("columnalign") || "").split(/\s+/).filter(Boolean);
		const jc = (i: number): string => ({ left: "left", right: "right" } as Record<string, string>)[al[Math.min(i, al.length - 1)] ?? ""] || "center";
		let mcs = "";
		for (let i = 0; i < cols; i++) mcs += `<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${jc(i)}"/></m:mcPr></m:mc>`;
		const body = rows
			.map((r) => {
				const cs = this.kids(r);
				let x = "";
				for (let i = 0; i < cols; i++) x += this.e(cs[i] ? this.conv(cs[i] as Element) : "");
				return `<m:mr>${x}</m:mr>`;
			})
			.join("");
		return `<m:m>${this.pr("mPr", `<m:baseJc m:val="center"/><m:plcHide m:val="on"/><m:mcs>${mcs}</m:mcs>`)}${body}</m:m>`;
	}

	other(n: Element): string {
		if (n.localName === "merror") return this.linear(n, "the LaTeX has an error; exported as plain text");
		return this.linear(n, `<${n.localName}> is not supported; exported as plain text`);
	}
}

/** `mml`: KaTeX renderToString(..., { output: "mathml" }) (the outer span may stay). `rPr`: the
 *  <a:rPr .../> every m:r carries. `parser` comes from the caller's window. Returns `omml: null`
 *  when the MathML cannot be parsed. */
export function mathmlToOmml(mml: string, rPr: string, parser: DOMParser): { omml: string | null; warnings: string[] } {
	const src = String(mml).replace(/^[\s\S]*?(<math[\s>])/, "$1").replace(/(<\/math>)[\s\S]*$/, "$1");
	const doc = parser.parseFromString(src, "application/xml");
	const root = doc.documentElement;
	if (doc.getElementsByTagName("parsererror").length || !root || root.localName !== "math") return { omml: null, warnings: ["MathML could not be parsed"] };
	const c = new Converter(rPr || "");
	const omml = `<m:oMath>${c.seq(c.kids(root))}</m:oMath>`;
	return { omml, warnings: [...new Set(c.warnings)] };
}
