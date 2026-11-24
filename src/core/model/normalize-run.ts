/* Field normalizers for runs, paragraphs and element styles. Hand-pasted and AI-generated JSON all
 * passes through here: an optional field with a wrong type or range is deleted or clamped back to
 * a legal value, so a bad value never travels as far as export (the export library mostly writes
 * invalid values silently, and PowerPoint then asks to repair the file). Every function mutates the
 * object it is given; normalizeDeck() only hands them its own copy. */
import { GRAD_MAX, SHADOW_DEF } from "./constants";
import type { BorderLine } from "./types";
import { clampN, hex6, isObj, num, str, type Rec } from "./util";

function normBool(r: Rec, k: string): void {
	if (!(k in r)) return;
	if (r[k] === true || r[k] === "true" || r[k] === 1) r[k] = true;
	else delete r[k];
}

function normRunLink(l: unknown): Rec | null {
	if (isObj(l) && typeof l.url === "string" && l.url.trim()) return { url: l.url.trim() };
	if (isObj(l) && num(l.slide) > 0) return { slide: Math.round(num(l.slide)) };
	return null;
}

function normRunEffects(r: Rec): void {
	if ("outline" in r) {
		const o = r.outline;
		const c = hex6(isObj(o) ? o.color : undefined) || "FFFFFF";
		if (isObj(o)) r.outline = { size: clampN(o.size, 0.25, 8, 1), color: c };
		else delete r.outline;
	}
	if ("glow" in r) {
		const g = r.glow;
		const c = hex6(isObj(g) ? g.color : undefined) || "FFFF00";
		if (isObj(g)) r.glow = { size: clampN(g.size, 1, 50, 8), color: c, opacity: clampN(g.opacity, 0, 1, 0.6) };
		else delete r.glow;
	}
}

/** Optional run styles. sup and sub are exclusive; sup wins. */
export function normRunOpts(r: Rec): void {
	if (!r.underline) delete r.underline;
	else r.underline = true;
	if (!r.strike) delete r.strike;
	else r.strike = true;
	normBool(r, "sup");
	normBool(r, "sub");
	if (r.sup && r.sub) delete r.sub;
	if ("highlight" in r) {
		const h = hex6(r.highlight);
		if (h) r.highlight = h;
		else delete r.highlight;
	}
	if ("charSpacing" in r) {
		const n = num(r.charSpacing);
		if (isFinite(n) && n !== 0) r.charSpacing = Math.max(-5, Math.min(30, n));
		else delete r.charSpacing;
	}
	if ("fontFace" in r) {
		const f = str(r.fontFace || "").trim();
		if (f) r.fontFace = f;
		else delete r.fontFace;
	}
	normRunEffects(r);
	if ("link" in r) {
		const l = normRunLink(r.link);
		if (l) r.link = l;
		else delete r.link;
	}
}

/** Bullet and paragraph spacing. */
export function normParaOpts(p: Rec): void {
	if ("bullet" in p) {
		const b = p.bullet;
		if (isObj(b)) {
			const o: Rec = { type: b.type === "number" ? "number" : "bullet", level: Math.max(0, Math.min(8, Math.round(num(b.level)) || 0)) };
			// startAt is kept only when written: without it the list continues the current run of
			// numbers (see numberSeqs). Filling in 1 would restart a list meant to continue from 9.
			if (o.type === "number") {
				const s = Math.round(num(b.startAt));
				if (s >= 1) o.startAt = s;
			} else if (/^[0-9A-Fa-f]{4}$/.test(str(b.code || ""))) o.code = str(b.code).toUpperCase();
			p.bullet = o;
		} else delete p.bullet;
	}
	for (const k of ["spaceBefore", "spaceAfter"]) {
		if (!(k in p)) continue;
		const n = num(p[k]);
		if (isFinite(n) && n > 0) p[k] = Math.min(72, n);
		else delete p[k];
	}
}

/** A table border: {pt, color, dash?} or null. */
export function normBorder(v: unknown): BorderLine | null {
	if (!isObj(v)) return null;
	const c = hex6(v.color);
	if (!c) return null;
	return { pt: clampN(v.pt, 0.25, 12, 0.75), color: c, ...(v.dash ? { dash: true as const } : {}) };
}

/** Native shadow: kept only when valid. */
export function normShadow(o: Rec): void {
	const s = o.shadow;
	if (!isObj(s) || !hex6(s.color || SHADOW_DEF.color)) {
		delete o.shadow;
		return;
	}
	o.shadow = {
		blur: clampN(s.blur, 0, 100, SHADOW_DEF.blur),
		offset: clampN(s.offset, 0, 100, SHADOW_DEF.offset),
		angle: Math.round(clampN(s.angle, 0, 359, SHADOW_DEF.angle)),
		color: hex6(s.color) || SHADOW_DEF.color,
		opacity: clampN(s.opacity, 0, 1, SHADOW_DEF.opacity),
	};
}

/** Element-level hyperlink (shape, image, chart, line): {url | slide, tooltip?}. */
export function normElLink(el: Rec): void {
	const l = el.link;
	if (!isObj(l)) {
		delete el.link;
		return;
	}
	const o: Rec | null = typeof l.url === "string" && l.url.trim() ? { url: l.url.trim() } : num(l.slide) > 0 ? { slide: Math.round(num(l.slide)) } : null;
	if (!o) {
		delete el.link;
		return;
	}
	if (l.tooltip !== null && l.tooltip !== undefined && str(l.tooltip).trim()) o.tooltip = str(l.tooltip).trim().slice(0, 200);
	el.link = o;
}

/* Gradient: needs at least two stops, otherwise the key is dropped (back to the solid fill).
   Stops are stored sorted, so drawing and export never sort again. */
export function normGrad(el: Rec): void {
	const g = el.grad;
	if (!isObj(g) || !Array.isArray(g.stops)) {
		delete el.grad;
		return;
	}
	const stops = (g.stops as unknown[])
		.map((s) => {
			const o = isObj(s) ? s : {};
			return { pos: Math.max(0, Math.min(100, Math.round(num(o.pos)) || 0)), color: hex6(o.color) };
		})
		.filter((s) => s.color)
		.slice(0, GRAD_MAX)
		.sort((a, b) => a.pos - b.pos);
	if (stops.length < 2) {
		delete el.grad;
		return;
	}
	el.grad = { type: g.type === "radial" ? "radial" : "linear", angle: (((Math.round(num(g.angle)) || 0) % 360) + 360) % 360, stops };
}
