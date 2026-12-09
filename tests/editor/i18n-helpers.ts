/* Shared by the I02 tests: what a person can see or hover in an editor, and the test for Chinese in it. */

/** An ideograph or a fullwidth punctuation mark. The deck's own content is English on purpose, so any found comes from the interface. */
export const HAN = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;

/** Every text node, and every title, aria-label, placeholder and alt attribute, under `root`. */
export function seen(root: Element): string[] {
	const out: string[] = [];
	const walk = (n: Node): void => {
		if (n.nodeType === 3) {
			const t = (n.textContent ?? "").trim();
			if (t) out.push(t);
			return;
		}
		if (n.nodeType !== 1) return;
		const el = n as Element;
		if (el.tagName === "STYLE" || el.tagName === "SCRIPT") return;
		for (const a of ["title", "aria-label", "placeholder", "alt"]) {
			const v = el.getAttribute(a);
			if (v) out.push(`[${a}] ${v}`);
		}
		for (const c of Array.from(el.childNodes)) walk(c);
	};
	walk(root);
	return out;
}
export const chinese = (root: Element): string[] => seen(root).filter((s) => HAN.test(s));
export const all = <T extends HTMLElement>(root: Element, r: string): T[] => Array.from(root.querySelectorAll<T>(`[data-role="${r}"]`));
