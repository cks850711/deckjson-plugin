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
}

export function h<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, spec: NodeSpec = {}, children: readonly Node[] = []): HTMLElementTagNameMap[K] {
	const node = doc.createElement(tag);
	if (spec.cls) node.className = spec.cls;
	if (spec.role) node.dataset.role = spec.role;
	for (const [k, v] of Object.entries(spec.attrs ?? {})) node.setAttribute(k, v);
	if (spec.text !== undefined) node.textContent = spec.text;
	for (const c of children) node.appendChild(c);
	return node;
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
