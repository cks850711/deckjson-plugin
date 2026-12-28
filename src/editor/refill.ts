/* Shows new contents in a panel without replacing its controls (K88). While a control is being replaced, the browser
 * may be moving the focus to it (Tab), waiting for the release of a click on it, or showing the list it opened: all
 * three are lost with it. The panel's listeners must be on what holds it, as those of the settings dialog are:
 * listeners of the new nodes are not taken over. */
import type { EditorInstance } from "./instance";
import { isElement, isInput, isSelect } from "./realm";
import { showValue } from "./typed-field";

const sameRows = (a: Node, b: Node): boolean =>
	a.nodeType === b.nodeType && a.nodeName === b.nodeName && a.childNodes.length === b.childNodes.length && Array.from(a.childNodes).every((n, i) => sameRows(n, b.childNodes[i] as Node));

function takeAttributes(node: Element, now: Element): void {
	for (const a of Array.from(node.attributes)) if (!now.hasAttribute(a.name)) node.removeAttribute(a.name);
	for (const a of Array.from(now.attributes)) if (node.getAttribute(a.name) !== a.value) node.setAttribute(a.name, a.value);
}

function take(ed: EditorInstance, node: Node, now: Node): void {
	if (!isElement(node) || !isElement(now)) {
		if (node.nodeValue !== now.nodeValue) node.nodeValue = now.nodeValue;
		return;
	}
	takeAttributes(node, now);
	node.childNodes.forEach((n, i) => take(ed, n, now.childNodes[i] as Node));
	/* What a control shows is not in its attributes. After the options of a list. */
	if (isSelect(node) && isSelect(now)) node.value = now.value;
	else if (isInput(node) && isInput(now)) {
		node.checked = now.checked;
		showValue(ed, node, now.value);
	}
}

/** Fills `within` with what `next` holds: its own nodes take that over when the rows are the same, otherwise they are replaced. */
export function refill(ed: EditorInstance, within: HTMLElement, next: HTMLElement): void {
	if (sameRows(within, next)) within.childNodes.forEach((n, i) => take(ed, n, next.childNodes[i] as Node));
	else within.replaceChildren(...Array.from(next.childNodes));
}
