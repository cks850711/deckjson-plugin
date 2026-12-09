// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { tick } from "../editor/crop-helpers";

// T01: a deck tab dragged out into a pop-out window. Obsidian moves the tab's DOM into the new
// window's document and tells each node that was moved through `onWindowMigrated`; the view must
// then listen for selectionchange on the new document (it only fires on the document it happens in)
// and stop listening on the old one. Two happy-dom windows stand in for the two Obsidian windows.

class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	unload(): void {}
}
class Scope {
	constructor(readonly parent?: unknown) {}
	register(): object {
		return {};
	}
}
class FileView extends Component {
	file: unknown = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	/** Listeners passed to onWindowMigrated, as Obsidian keeps them on the node. */
	migrated: ((win: Window) => void)[] = [];
	constructor(readonly leaf: { app: unknown }) {
		super();
		this.app = leaf.app;
		(this.contentEl as unknown as { onWindowMigrated(fn: (win: Window) => void): () => void }).onWindowMigrated = (fn) => {
			this.migrated.push(fn);
			return () => void this.migrated.splice(this.migrated.indexOf(fn), 1);
		};
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
}
const api = { FileView, Scope, getLanguage: () => "zh-TW" } as unknown as ObsidianApi;
const DeckEditorView = createDeckViewClass(api);
type View = InstanceType<typeof DeckEditorView>;
type Probe = { migrated: ((win: Window) => void)[]; tab: { editor: { handleSelectionChange(): void } } };

const views: View[] = [];
afterEach(() => {
	for (const v of views.splice(0)) (v as unknown as { unload(): void }).unload();
	document.body.replaceChildren();
});

async function openView(): Promise<View> {
	const u = await deckToBytes({ format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "t", type: "text", x: 40, y: 40, w: 160, h: 60, text: "t" }] }] });
	const bytes = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
	let active: unknown = null;
	const app = { scope: {}, vault: { readBinary: () => Promise.resolve(bytes) }, workspace: { getActiveViewOfType: () => active } };
	const v = new DeckEditorView({ app } as never);
	views.push(v);
	document.body.appendChild(v.containerEl);
	(v as unknown as { file: unknown }).file = { path: "a" };
	await v.onLoadFile({ path: "a" } as never);
	active = v;
	return v;
}

/** What Obsidian does to a tab dragged out: the DOM goes into the new window's document, then the nodes are told. */
function dragOut(v: View): Document {
	const win = new Window();
	const doc = win.document as unknown as Document;
	doc.body.appendChild(doc.adoptNode(v.containerEl));
	for (const fn of [...(v as unknown as Probe).migrated]) fn(win);
	return doc;
}

function countSelectionChanges(v: View): () => number {
	let n = 0;
	(v as unknown as Probe).tab.editor.handleSelectionChange = () => void n++;
	return () => n;
}

describe("T01 a deck tab dragged out into a pop-out window", () => {
	it("T01 selectionchange of the pop-out window's document reaches the editor", async () => {
		const v = await openView();
		const seen = countSelectionChanges(v);
		const popout = dragOut(v);
		popout.dispatchEvent(new Event("selectionchange"));
		await tick();
		expect(seen()).toBe(1);
	});

	it("T01 the document the tab left no longer reaches the editor", async () => {
		const v = await openView();
		const seen = countSelectionChanges(v);
		dragOut(v);
		document.dispatchEvent(new Event("selectionchange"));
		await tick();
		expect(seen()).toBe(0);
	});

	it("T01 the tab still hears its own document before it is moved", async () => {
		const v = await openView();
		const seen = countSelectionChanges(v);
		document.dispatchEvent(new Event("selectionchange"));
		expect(seen()).toBe(1);
	});

	it("T01 told twice of the same window, the editor still hears one selectionchange once", async () => {
		const v = await openView();
		const seen = countSelectionChanges(v);
		const popout = dragOut(v);
		for (const fn of [...(v as unknown as Probe).migrated]) fn(popout.defaultView as unknown as Window);
		popout.dispatchEvent(new Event("selectionchange"));
		expect(seen()).toBe(1);
	});
});
