/* The editor's only way to build DOM. The editor may not import the host API (createEl() lives in
 * the shell layer) and may not use innerHTML, so it creates nodes through the document its root
 * belongs to: a pop-out window has a document of its own. */

export interface NodeSpec {
	/** Class names, space separated. */
	cls?: string;
	/** Value of `data-role`: how tests and other modules find a node inside one editor. */
	role?: string;
	attrs?: Readonly<Record<string, string>>;
	text?: string;
	/** A face that is only a sign; see setSign. */
	sign?: string;
}

export function h<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, spec: NodeSpec = {}, children: readonly Node[] = []): HTMLElementTagNameMap[K] {
	const node = doc.createElement(tag);
	if (spec.cls) node.className = spec.cls;
	if (spec.role) node.dataset.role = spec.role;
	for (const [k, v] of Object.entries(spec.attrs ?? {})) node.setAttribute(k, v);
	if (spec.text !== undefined) node.textContent = spec.text;
	if (spec.sign !== undefined) setSign(doc, node, spec.sign);
	for (const c of children) node.appendChild(c);
	return node;
}

/** Names the boxes and lists beside a written label after it, unless they already say what they are: the label is
 *  text next to them, which a screen reader does not tie to them. */
export function nameBoxes(nodes: readonly Node[], name: string): void {
	for (const node of nodes as readonly HTMLElement[]) {
		if (!/^(INPUT|SELECT)$/.test(node.nodeName) || node.getAttribute("type") === "checkbox") continue;
		if (!node.getAttribute("title") && !node.getAttribute("aria-label")) node.setAttribute("aria-label", name);
	}
}

/** A button face that is only a sign (×, ↶, ◉) is hidden from screen readers, so that they read the button's title
 *  and not the sign (K62). It takes no pointer events (editor.css): a press still lands on the button. */
export function setSign(doc: Document, node: HTMLElement, sign: string): void {
	if (node.textContent === sign && node.firstElementChild) return;
	node.replaceChildren(h(doc, "span", { cls: "dje-sign", text: sign, attrs: { "aria-hidden": "true" } }));
}

/** Writes a reminder into `node`; a warning sign it begins with goes into a part of its own, which alone has the
 *  warning colour (editor.css). The text of `node` is `text` either way. */
export function setWarningText(doc: Document, node: HTMLElement, text: string): void {
	if (!text.startsWith("⚠")) node.textContent = text;
	else node.replaceChildren(h(doc, "span", { cls: "dje-warn-icon", text: "⚠" }), doc.createTextNode(text.slice(1)));
}

/** First node with `data-role` = `role` under `scope`. */
export function byRole(scope: ParentNode, role: string): HTMLElement | null {
	return scope.querySelector<HTMLElement>(`[data-role="${role}"]`);
}
