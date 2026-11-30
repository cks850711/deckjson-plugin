// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { EditorTab, type TabHost } from "../../src/shell/editor-tab";

// One editor tab as the Obsidian view drives it: the file read and the "is this tab active" answer
// are stand-ins, the editor is real. Checks what the tab does, not pixels.

const deckOf = (label: string, ids: string[]) => ({
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [{ id: "p1", elements: ids.map((id, n) => ({ id, type: "text", x: 40 + n * 200, y: 40, w: 160, h: 60, text: `${label} ${id}` })) }],
});

const open: EditorTab[] = [];
afterEach(() => {
	for (const t of open.splice(0)) t.close();
	document.body.replaceChildren();
});

function host(bytes: Promise<ArrayBuffer> | (() => Promise<ArrayBuffer>), over: Partial<TabHost> = {}): TabHost {
	return { lang: "zh-TW", idPrefix: "t", isActive: () => true, readFile: typeof bytes === "function" ? bytes : () => bytes, ...over };
}

async function bytesOf(deck: object): Promise<ArrayBuffer> {
	const u = await deckToBytes(deck);
	return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}

async function tab(deck: object, over: Partial<TabHost> = {}): Promise<{ t: EditorTab; root: HTMLElement }> {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const t = new EditorTab(root, host(bytesOf(deck), over));
	open.push(t);
	await t.open();
	return { t, root };
}

const role = (root: HTMLElement, r: string) => root.querySelector(`[data-role="${r}"]`);
const press = (key: string, init: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, cancelable: true, ...init });

describe("the editor tab", () => {
	it("T05 opening a deck shows the editor: toolbar, page list, slide and property panel", async () => {
		const { root, t } = await tab(deckOf("A", ["a1", "a2"]));
		for (const r of ["toolbar", "page-panel", "slide", "props", "add-text"]) expect(role(root, r), r).not.toBeNull();
		expect(root.querySelectorAll('[data-role="slide"] [data-id]').length).toBe(2);
		expect(t.editor?.debugState().page).toBe("p1");
	});

	it("K12 only an active tab takes the focus when it opens, so a paste reaches it and a background tab steals nothing", async () => {
		const active = await tab(deckOf("A", ["a1"]), { isActive: () => true });
		expect(document.activeElement).toBe(active.root);
		const input = document.createElement("input");
		document.body.appendChild(input);
		input.focus();
		const background = await tab(deckOf("B", ["b1"]), { isActive: () => false, idPrefix: "tb" });
		expect(document.activeElement).toBe(input);
		expect(document.activeElement).not.toBe(background.root);
	});

	it("T05 two tabs each have their own editor and do not affect each other", async () => {
		const a = await tab(deckOf("A", ["a1", "a2"]), { idPrefix: "ta" });
		const b = await tab(deckOf("B", ["b1"]), { idPrefix: "tb" });
		expect(a.t.editor).not.toBe(b.t.editor);
		a.t.editor?.setSelection(["a1"]);
		expect(a.t.handleKey(press("ArrowRight"))).toBe(true);
		b.t.editor?.setSelection(["b1"]);
		(role(b.root, "add-text") as HTMLElement).click();
		await b.t.editor?.render();
		const sa = a.t.editor?.debugState();
		const sb = b.t.editor?.debugState();
		expect(sa?.selection).toEqual(["a1"]);
		expect(JSON.stringify(sa?.deck)).not.toContain("b1");
		const els = (s: typeof sa) => (s?.deck as { pages: { elements: { id: string; x: number }[] }[] }).pages[0]?.elements ?? [];
		expect(els(sa).find((e) => e.id === "a1")?.x).toBe(41);
		expect(els(sa).length).toBe(2);
		expect(els(sb).length).toBe(2);
		expect(els(sb).find((e) => e.id === "b1")?.x).toBe(40);
		expect(a.root.querySelectorAll('[data-role="slide"] [data-id]').length).toBe(2);
	});

	it("T05 closing the tab takes the editor away and leaves no listener on the document or window", async () => {
		const adds: string[] = [];
		const docAdd = document.addEventListener.bind(document);
		const winAdd = window.addEventListener.bind(window);
		document.addEventListener = ((...a: Parameters<typeof docAdd>) => (adds.push(`document ${a[0]}`), docAdd(...a))) as typeof docAdd;
		window.addEventListener = ((...a: Parameters<typeof winAdd>) => (adds.push(`window ${a[0]}`), winAdd(...a))) as typeof winAdd;
		try {
			const { root, t } = await tab(deckOf("A", ["a1"]));
			const ed = t.editor;
			t.close();
			expect(t.editor).toBeNull();
			expect(ed?.isDestroyed()).toBe(true);
			expect(root.childElementCount).toBe(0);
			expect(adds).toEqual([]);
		} finally {
			document.addEventListener = docAdd;
			window.addEventListener = winAdd;
		}
	});

	it("T05 a tab closed before the file is read never mounts an editor", async () => {
		let release: (b: ArrayBuffer) => void = () => undefined;
		const root = document.createElement("div");
		const t = new EditorTab(root, host(() => new Promise<ArrayBuffer>((r) => (release = r))));
		const opening = t.open();
		t.close();
		release(await bytesOf(deckOf("A", ["a1"])));
		await opening;
		expect(t.editor).toBeNull();
		expect(root.childElementCount).toBe(0);
	});

	it("T05 opening another file in the same tab replaces the editor and destroys the old one", async () => {
		const { t, root } = await tab(deckOf("A", ["a1"]));
		const first = t.editor;
		await t.open();
		expect(first?.isDestroyed()).toBe(true);
		expect(t.editor).not.toBe(first);
		expect(root.querySelectorAll('[data-role="slide"]').length).toBe(1);
	});

	it("T05 a file that is not a deck shows a message instead of an editor", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const t = new EditorTab(root, host(Promise.resolve(new TextEncoder().encode("not json").buffer)));
		open.push(t);
		await t.open();
		expect(t.editor).toBeNull();
		expect(role(root, "slide")).toBeNull();
		expect(root.textContent).toContain("無法顯示這份簡報");
	});

	it("T05 keys go to the editor of this tab only while it is the active one", async () => {
		let active = true;
		const { t } = await tab(deckOf("A", ["a1"]), { isActive: () => active });
		t.editor?.setSelection(["a1"]);
		active = false;
		expect(t.handleKey(press("ArrowRight"))).toBe(false);
		active = true;
		expect(t.handleKey(press("ArrowRight"))).toBe(true);
	});

	it("T05 selectionchange reaches the editor only while the tab is active", async () => {
		let active = false;
		const { t } = await tab(deckOf("A", ["a1"]), { isActive: () => active });
		let seen = 0;
		const ed = t.editor;
		if (!ed) throw new Error("no editor");
		ed.handleSelectionChange = () => void seen++;
		t.handleSelectionChange();
		expect(seen).toBe(0);
		active = true;
		t.handleSelectionChange();
		expect(seen).toBe(1);
	});

	it("T05 the editor gets Obsidian's language code as it is", async () => {
		const { t } = await tab({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [] }] }, { lang: "zh-TW" });
		expect((t.editor as unknown as { envLang: string }).envLang).toBe("zh-TW");
	});

	it("T05 opening, editing and closing read the file once and never touch the file's contents on disk", async () => {
		const calls: string[] = [];
		const bytes = await bytesOf(deckOf("A", ["a1"]));
		// Everything the tab can reach is this object; any member other than readFile is a write path.
		const h = host(() => (calls.push("readFile"), Promise.resolve(bytes)));
		const guarded = new Proxy(h, { get: (o, k) => (k in o ? (Reflect.get(o, k) as unknown) : (calls.push(`unexpected ${String(k)}`), undefined)) });
		const root = document.createElement("div");
		document.body.appendChild(root);
		const t = new EditorTab(root, guarded);
		await t.open();
		t.editor?.setSelection(["a1"]);
		t.handleKey(press("ArrowRight"));
		t.handleKey(press("Delete"));
		t.handleKey(press("z", { metaKey: true }));
		(role(root, "add-text") as HTMLElement).click();
		await t.editor?.render();
		t.close();
		expect(calls).toEqual(["readFile"]);
		expect(Object.keys(h).sort()).toEqual(["idPrefix", "isActive", "lang", "readFile"]);
	});
});
