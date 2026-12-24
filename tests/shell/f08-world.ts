/* A stand-in for the part of Obsidian's workspace that opening a file goes through (F08), written after what
 * Obsidian 1.13.7 does: every way of opening ends in leaf.setViewState(); a view of another type is made and
 * opened first and then given the state; a file view loads the file in setState(); a tab nobody looks at yet is
 * "deferred" and only keeps its state; iterateAllLeaves() stops when the callback returns something truthy. */
import { createDeckViewClass, VIEW_TYPE_DECK, type ObsidianApi } from "../../src/shell/deck-view";
import { createKit } from "../../src/shell/kit";
import { DeckTabs, interceptOpens } from "../../src/shell/one-tab";
import type { CopyStore, WorkingCopy } from "../../src/shell/working-copy";
import { FakeModal, FakeNotice } from "./dialog-fakes";
import { ManualTimers, bytesOf, deckWith } from "./doc-rig";
import { Vault, env } from "./memory-vault";

export class Component {
	private registered: (() => void)[] = [];
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
		this.register(() => el.removeEventListener(type, fn));
	}
	registerEvent(): void {}
	register(fn: () => void): void {
		this.registered.push(fn);
	}
	unload(): void {
		for (const f of this.registered.splice(0).reverse()) f();
	}
}

class Scope {
	constructor(readonly parent?: unknown) {}
	register(): object {
		return {};
	}
}

export interface State {
	type: string;
	state?: { file?: string };
}

interface AnyView {
	getViewType(): string;
	getState(): { file?: string };
	setState(state: { file?: string }): Promise<void>;
	onClose(): Promise<void>;
	unload(): void;
}

class PlainView extends Component {
	file: string | undefined;
	constructor(private readonly type: string) {
		super();
	}
	getViewType(): string {
		return this.type;
	}
	getState(): { file?: string } {
		return this.file ? { file: this.file } : {};
	}
	setState(state: { file?: string }): Promise<void> {
		this.file = state.file;
		return Promise.resolve();
	}
	onClose(): Promise<void> {
		return Promise.resolve();
	}
}

/** Per-path working copies, so that what one tab does to the copy of a deck is seen. */
export class Copies implements CopyStore {
	readonly kept = new Map<string, WorkingCopy>();
	reads = 0;
	read(path: string): Promise<WorkingCopy | null> {
		this.reads++;
		return Promise.resolve(this.kept.get(path) ?? null);
	}
	write(copy: WorkingCopy): Promise<void> {
		this.kept.set(copy.path, copy);
		return Promise.resolve();
	}
	clear(path: string): Promise<void> {
		this.kept.delete(path);
		return Promise.resolve();
	}
}

export async function makeWorld() {
	const files = new Map<string, { path: string; basename: string; bytes: ArrayBuffer }>();
	for (const name of ["a", "b"]) files.set(`${name}.deck`, { path: `${name}.deck`, basename: name, bytes: await bytesOf(deckWith(name)) });
	const reads: string[] = [];
	const copies = new Copies();
	const timers = new ManualTimers();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(new Vault()) });

	class FileView extends Component {
		file: { path: string; basename: string } | null = null;
		navigation = false;
		scope: Scope | null = null;
		app: unknown;
		containerEl = document.createElement("div");
		contentEl = this.containerEl.appendChild(document.createElement("div"));
		constructor(readonly leaf: Leaf) {
			super();
			this.app = leaf.app;
		}
		getDisplayText(): string {
			return this.file?.basename ?? "";
		}
		getState(): { file?: string } {
			return this.file ? { file: this.file.path } : {};
		}
		async setState(state: { file?: string }): Promise<void> {
			await this.loadFile(state.file ? (files.get(state.file) ?? null) : null);
		}
		async loadFile(file: { path: string; basename: string } | null): Promise<void> {
			if (this.file === file) return;
			if (this.file) await this.onUnloadFile(this.file);
			this.file = file;
			if (file) await this.onLoadFile(file);
		}
		async onLoadFile(_file: unknown): Promise<void> {}
		async onUnloadFile(_file: unknown): Promise<void> {}
		async onClose(): Promise<void> {
			await this.loadFile(null);
		}
	}

	class Workspace {
		layoutReady = true;
		leaves: Leaf[] = [];
		activeLeaf: Leaf | null = null;
		revealed: Leaf[] = [];
		revealThrows = false;
		private clock = 0;
		iterateAllLeaves(fn: (leaf: Leaf) => unknown): void {
			for (const leaf of this.leaves.slice()) if (fn(leaf)) return;
		}
		getActiveViewOfType(type: abstract new (...args: never[]) => unknown): unknown {
			return this.activeLeaf?.view instanceof type ? this.activeLeaf.view : null;
		}
		setActiveLeaf(leaf: Leaf): void {
			if (!this.leaves.includes(leaf)) return;
			this.activeLeaf = leaf;
			leaf.activeTime = ++this.clock;
		}
		async revealLeaf(leaf: Leaf): Promise<void> {
			if (this.revealThrows) throw new Error("cannot reveal");
			this.revealed.push(leaf);
			await leaf.loadIfDeferred();
		}
		/** A new tab, as getLeaf("tab"), a split or a new window makes one: empty, and in the workspace. */
		tab(): Leaf {
			const leaf = new Leaf();
			this.leaves.push(leaf);
			return leaf;
		}
	}

	const workspace = new Workspace();
	const app = {
		scope: {},
		workspace,
		vault: {
			readBinary: (f: { path: string }) => (reads.push(f.path), Promise.resolve((files.get(f.path) as { bytes: ArrayBuffer }).bytes)),
			modifyBinary: (f: { path: string }, bytes: ArrayBuffer) => {
				(files.get(f.path) as { bytes: ArrayBuffer }).bytes = bytes;
				return Promise.resolve();
			},
		},
	};

	const creators = new Map<string, (leaf: Leaf) => AnyView>();

	class Leaf {
		readonly app = app;
		view: AnyView = new PlainView("empty");
		isDeferred = false;
		pinned = false;
		activeTime = 0;
		private deferred: State | null = null;
		getViewState(): State {
			return this.deferred ?? { type: this.view.getViewType(), state: this.view.getState() };
		}
		/** `later`: the tab is not on screen, only its state is kept (a deferred view). */
		async setViewState(state: State, later?: unknown): Promise<void> {
			const type = state.type;
			if (later === "deferred") {
				await this.open(new PlainView(type));
				this.isDeferred = true;
				this.deferred = { type, state: state.state };
				return;
			}
			if (this.isDeferred || type !== this.view.getViewType()) {
				this.isDeferred = false;
				this.deferred = null;
				await this.open(creators.get(type)?.(this) ?? new PlainView(type));
			}
			await this.view.setState(state.state ?? {});
		}
		async loadIfDeferred(): Promise<void> {
			if (this.deferred) await this.setViewState(this.deferred);
		}
		private async open(view: AnyView): Promise<void> {
			const old = this.view;
			await old.onClose();
			old.unload();
			this.view = view;
			document.body.appendChild((view as unknown as { containerEl?: HTMLElement }).containerEl ?? document.createElement("div"));
		}
		updateHeader(): void {}
		detach(): void {
			const i = workspace.leaves.indexOf(this);
			if (i < 0) return;
			workspace.leaves.splice(i, 1);
			if (workspace.activeLeaf === this) workspace.activeLeaf = null;
			const view = this.view;
			(view as unknown as { containerEl?: HTMLElement }).containerEl?.remove();
			void view.onClose().then(() => view.unload());
		}
	}

	const tabs = new DeckTabs(workspace, VIEW_TYPE_DECK, (fn) => void setTimeout(fn, 0));
	const unhooked = Reflect.get<Leaf, "setViewState">(Leaf.prototype, "setViewState");
	const restore = interceptOpens(Leaf.prototype, tabs);
	const api = { FileView, Scope, getLanguage: () => "zh-TW", kit, docs: { copies, timers }, tabs } as unknown as ObsidianApi;
	const View = createDeckViewClass(api);
	creators.set(VIEW_TYPE_DECK, (leaf) => new View(leaf as never) as unknown as AnyView);

	return { workspace, app, files, reads, copies, timers, tabs, restore, unhooked, Leaf, View, kit };
}

export type World = Awaited<ReturnType<typeof makeWorld>>;
export type FakeLeaf = InstanceType<World["Leaf"]>;
