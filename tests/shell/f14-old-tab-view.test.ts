// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { followRenames } from "../../src/shell/follow-renames";
import { createKit } from "../../src/shell/kit";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { installFakeCanvas } from "../core/render-dom";
import { CopyFolder } from "./copy-folder";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { ManualTimers, bytesOf } from "./doc-rig";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

// F14 with the real view and the real followRenames(). As in Obsidian, a rename changes the path of the file object
// itself first, the one an open tab holds, and tells of it in the same turn.

class Component {
	private closers: (() => void)[] = [];
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	registerEvent(): void {}
	register(fn: () => void): void {
		this.closers.push(fn);
	}
	unload(): void {
		for (const f of this.closers.splice(0)) f();
	}
}
class Scope {
	register(): object {
		return {};
	}
}
interface DeckFile { path: string; basename: string }
class FileView extends Component {
	file: DeckFile | null = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	constructor(readonly leaf: { app: unknown }) {
		super();
		this.app = leaf.app;
	}
	getDisplayText(): string {
		return this.file?.basename ?? "";
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
}

const DECK = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [{ id: "t0", type: "text", x: 40, y: 40, w: 160, h: 60, text: "one" }] }] };
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const opened: Component[] = [];
afterEach(() => {
	for (const v of opened.splice(0)) v.unload();
	resetFakes();
});

/** A vault whose files are only names (every deck has the same content), with the plugin's copies following its renames. */
async function plugged() {
	const bytes = await bytesOf(DECK);
	const files = new Map<string, DeckFile>();
	const heard: ((f: DeckFile, old: string) => void)[] = [];
	const vault = {
		on: (name: string, fn: (f: DeckFile, old: string) => void) => {
			if (name === "rename") heard.push(fn);
			return {};
		},
		getAbstractFileByPath: (p: string) => files.get(p) ?? null,
		getFileByPath: (p: string) => files.get(p) ?? null,
		readBinary: () => Promise.resolve(bytes),
	};
	const folder = new CopyFolder();
	const store = new FolderCopyStore(folder, "rec", undefined, { free: (p) => !files.has(p) });
	followRenames({ app: { vault }, registerEvent: () => undefined } as never, store);

	const timers = new ManualTimers();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(new Vault()) });
	const View = createDeckViewClass({ FileView, Scope, getLanguage: () => "zh-TW", kit, docs: { copies: store, timers } } as unknown as ObsidianApi);
	const app = { scope: {}, vault: { ...vault, on: () => ({}) }, workspace: { getActiveViewOfType: () => null } };

	const create = (path: string): DeckFile => {
		const f = { path, basename: path };
		files.set(path, f);
		return f;
	};
	const rename = (from: string, to: string): void => {
		const f = files.get(from) as DeckFile;
		f.path = to;
		files.delete(from);
		files.set(to, f);
		for (const fn of heard) fn(f, from);
	};
	const open = async (file: DeckFile) => {
		const view = new View({ app, updateHeader: () => undefined, detach: () => undefined, setViewState: () => Promise.resolve() } as never);
		opened.push(view as unknown as Component);
		document.body.appendChild(view.containerEl);
		(view as unknown as { file: DeckFile }).file = file;
		await view.onLoadFile(file as never);
		const addText = (): void => (view.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
		/** An edit, and the time until its copy is written. */
		const type = async (): Promise<void> => {
			addText();
			await pause();
			timers.run(LOOK_MS);
			timers.run(COPY_MS);
			await pause();
		};
		return { view, addText, type };
	};
	/** The decks a copy is kept of, once the store has done what it was told. */
	const kept = async (): Promise<string[]> => {
		await store.read("x");
		return (await listCopies(folder, "rec")).map((c) => c.path).sort();
	};
	return { files, store, create, rename, open, kept };
}

describe("F14 the view and the renames of the vault", () => {
	it("F14 view level: an old tab's copy stays when a later file at its path is renamed; that one opens without a question, and turning the plugin off keeps both", async () => {
		const p = await plugged();
		const old = await p.open(p.create("b.deck"));
		await old.type();
		expect(await p.kept()).toEqual(["b.deck"]);
		p.files.delete("b.deck");
		p.create("b.deck");
		p.rename("b.deck", "c.deck");
		expect(await p.kept()).toEqual(["b.deck"]);
		const c = await p.open(p.files.get("c.deck") as DeckFile);
		await pause();
		expect(FakeModal.made).toHaveLength(0);
		await c.type();
		expect(await p.kept()).toEqual(["b.deck", "c.deck"]);
		await old.view.onClose();
		await c.view.onClose();
		expect(await p.kept()).toEqual(["b.deck", "c.deck"]);
	});

	it("F14 view level: the copy of a tab on an existing deck follows a swap of two names, a folder, and a rename while the view closes", async () => {
		const p = await plugged();
		const a = await p.open(p.create("a.deck"));
		const b = await p.open(p.create("b.deck"));
		await a.type();
		await b.type();
		p.rename("a.deck", "tmp.deck");
		p.rename("b.deck", "a.deck");
		p.rename("tmp.deck", "b.deck");
		expect(await p.kept()).toEqual(["a.deck", "b.deck"]);
		p.rename("a.deck", "D/a.deck");
		p.rename("D/a.deck", "E/a.deck");
		expect(await p.kept()).toEqual(["E/a.deck", "b.deck"]);
		expect(p.store.location("b.deck", undefined)).not.toBe(p.store.location("E/a.deck", undefined));
		a.addText();
		const closing = a.view.onClose();
		p.rename("b.deck", "z.deck");
		await closing;
		expect(await p.kept()).toEqual(["E/a.deck", "z.deck"]);
	});
});
