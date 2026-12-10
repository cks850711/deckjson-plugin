import type { Component, Plugin, TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimDeckFiles } from "../../src/shell/claim-deck";
import type { EmbedCreator } from "../../src/shell/host-internals";

// T06: another plugin (the old viewer) may already open and embed .deck files. This plugin takes the
// extension over and says so once, takes it again when the other plugin lets go of it, and hands it back
// when this plugin goes first. The acceptance item itself (two real plugins in Obsidian, notices and
// tabs) is checked in Obsidian; these tests drive the same calls against stand-ins for the registries.

const VIEW = "deckjson-editor";
const OTHER_VIEW = "deckjson-view";

/** The view registry as Obsidian 1.13.7 has it: refuses a second owner of an extension with an exception and
 *  tells "extensions-updated" after every change. */
class FakeViews {
	types: Record<string, string> = {};
	creators = new Set<string>();
	handlers: Array<() => void> = [];
	getTypeByExtension(ext: string): string | undefined {
		return this.types[ext];
	}
	getViewCreatorByType(type: string): unknown {
		return this.creators.has(type) ? () => ({}) : undefined;
	}
	registerExtensions(exts: string[], type: string): void {
		for (const e of exts) if (this.types[e]) throw new Error(`Attempting to register an existing file extension ${e}`);
		for (const e of exts) this.types[e] = type;
		this.tell();
	}
	unregisterExtensions(exts: string[]): void {
		for (const e of exts) delete this.types[e];
		this.tell();
	}
	on(name: string, fn: () => void): never {
		const h = name === "extensions-updated" ? fn : () => undefined;
		this.handlers.push(h);
		return { off: () => void (this.handlers = this.handlers.filter((x) => x !== h)) } as never;
	}
	tell(): void {
		for (const h of this.handlers.slice()) h();
	}
}

class FakeEmbeds {
	embedByExtension: Record<string, EmbedCreator> = {};
	isExtensionRegistered(ext: string): boolean {
		return Object.prototype.hasOwnProperty.call(this.embedByExtension, ext);
	}
	registerExtension(ext: string, create: EmbedCreator): void {
		if (this.isExtensionRegistered(ext)) throw new Error(`already registered: ${ext}`);
		this.embedByExtension[ext] = create;
	}
	unregisterExtension(ext: string): void {
		delete this.embedByExtension[ext];
	}
}

/** Obsidian's Plugin as far as the claim uses it: cleanups run in reverse order at unload, events are taken off. */
class FakeLeaf {
	constructor(public type: string, public state: unknown) {}
	shown: string[] = [];
	getViewState() {
		return { type: this.type, state: this.state };
	}
	async setViewState(s: { type: string; state?: unknown }) {
		this.type = s.type;
		this.state = s.state;
		this.shown.push(s.type);
	}
}

/** A tab with a note; `drawnBy` says whose embed of a .deck file it holds, and it answers the selector accordingly. */
class FakeNote {
	rebuilt = 0;
	asked: string[] = [];
	constructor(public drawnBy: "ours" | "foreign") {}
	getViewState() {
		return { type: "markdown", state: {} };
	}
	view = {
		getViewType: () => "markdown",
		containerEl: { querySelector: (sel: string) => { this.asked.push(sel); return sel.includes(":not(:has") === (this.drawnBy === "foreign") ? {} : null; } },
	};
	rebuildView() {
		this.rebuilt++;
	}
}

function fakePlugin(views: FakeViews | undefined, embeds: FakeEmbeds | undefined, leaves: Array<FakeLeaf | FakeNote> = []) {
	const cleanups: Array<() => void> = [];
	const plugin = {
		app: { viewRegistry: views, embedRegistry: embeds, workspace: { iterateAllLeaves: (fn: (l: FakeLeaf | FakeNote) => void) => leaves.forEach(fn) } },
		register: (fn: () => void) => void cleanups.push(fn),
		registerEvent: (ref: { off(): void }) => void cleanups.push(() => ref.off()),
		registerExtensions: (exts: string[], type: string) => {
			views?.registerExtensions(exts, type);
			cleanups.push(() => views?.unregisterExtensions(exts));
		},
	};
	return { plugin: plugin as unknown as Plugin, unload: () => { for (const fn of cleanups.reverse()) fn(); cleanups.length = 0; } };
}

const creator = (name: string): EmbedCreator => Object.defineProperty(() => ({}) as Component, "name", { value: name });
const file = {} as TFile;

/** A plugin that registered `.deck` first, as the viewer does: its cleanups remove the extension by name. */
function viewer(views: FakeViews, embeds: FakeEmbeds) {
	const mine = creator("viewer");
	views.creators.add(OTHER_VIEW);
	views.registerExtensions(["deck"], OTHER_VIEW);
	embeds.registerExtension("deck", mine);
	return {
		mine,
		disable: () => {
			embeds.unregisterExtension("deck");
			views.unregisterExtensions(["deck"]);
			views.creators.delete(OTHER_VIEW);
		},
	};
}

const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(opts: { viewerFirst: boolean }, leaves: Array<FakeLeaf | FakeNote> = []) {
	const views = new FakeViews();
	const embeds = new FakeEmbeds();
	const other = opts.viewerFirst ? viewer(views, embeds) : undefined;
	const mine = fakePlugin(views, embeds, leaves);
	const ours = creator("ours");
	const said: string[] = [];
	claimDeckFiles(mine.plugin, { ext: "deck", viewType: VIEW, create: ours, tell: () => void said.push("told") });
	return { views, embeds, other, mine, ours, said };
}

beforeEach(() => {
	vi.stubGlobal("window", { setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) });
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("T06 taking over .deck from another plugin", () => {
	it("T06 a plugin that already has .deck loses both the tab view and the embeds, and the user is told once", () => {
		const t = setup({ viewerFirst: true });
		expect(t.views.getTypeByExtension("deck")).toBe(VIEW);
		expect(t.embeds.embedByExtension.deck).toBe(t.ours);
		expect(t.said).toEqual(["told"]);
	});

	it("T06 nobody is told when nobody had .deck", () => {
		const t = setup({ viewerFirst: false });
		expect(t.views.getTypeByExtension("deck")).toBe(VIEW);
		expect(t.embeds.embedByExtension.deck).toBe(t.ours);
		expect(t.said).toEqual([]);
	});

	it("T06 a registry that is not there is skipped without an error", () => {
		const mine = fakePlugin(undefined, undefined);
		expect(() => claimDeckFiles(mine.plugin, { ext: "deck", viewType: VIEW, create: creator("ours"), tell: () => undefined })).not.toThrow();
		expect(() => mine.unload()).not.toThrow();
	});
});

describe("T06 the other plugin lets go while this one is there", () => {
	it("T06 disabling the other plugin takes the tab view with it; this plugin takes it again, and says nothing more", async () => {
		const t = setup({ viewerFirst: true });
		t.other?.disable();
		expect(t.views.getTypeByExtension("deck")).toBeUndefined();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBe(VIEW);
		expect(t.embeds.embedByExtension.deck).toBe(t.ours);
		expect(t.said).toEqual(["told"]);
	});

	it("T06 an embed registration that vanished without a word is registered again at the next update", async () => {
		const t = setup({ viewerFirst: true });
		t.embeds.embedByExtension = {};
		t.views.tell();
		await later();
		expect(t.embeds.embedByExtension.deck).toBe(t.ours);
	});

	it("T06 taking over again does not go round in circles: one update, one more step at most", async () => {
		const t = setup({ viewerFirst: true });
		const before = t.views.handlers.length;
		t.views.tell();
		await later();
		await later();
		expect(t.views.handlers.length).toBe(before);
		expect(t.views.getTypeByExtension("deck")).toBe(VIEW);
	});
});

describe("T06 this plugin goes first", () => {
	it("T06 the other plugin that is still there gets the tab view and the embeds back", async () => {
		const t = setup({ viewerFirst: true });
		t.mine.unload();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBe(OTHER_VIEW);
		expect(t.embeds.embedByExtension.deck).toBe(t.other?.mine);
	});

	it("T06 nothing is registered when the other plugin has gone in the meantime", async () => {
		const t = setup({ viewerFirst: true });
		t.other?.disable();
		await later();
		t.mine.unload();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBeUndefined();
		expect(t.embeds.isExtensionRegistered("deck")).toBe(false);
	});

	it("T06 after the unload an update does not take the extension again", async () => {
		const t = setup({ viewerFirst: true });
		t.mine.unload();
		t.views.tell();
		await later();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBe(OTHER_VIEW);
	});

	it("T06 the viewer enabled again after a hand-back is taken from the same way: handed back, taken again, told again", async () => {
		const t = setup({ viewerFirst: true });
		t.mine.unload();
		await later();
		const second = fakePlugin(t.views, t.embeds);
		const said: string[] = [];
		claimDeckFiles(second.plugin, { ext: "deck", viewType: VIEW, create: creator("ours 2"), tell: () => void said.push("told") });
		expect(t.views.getTypeByExtension("deck")).toBe(VIEW);
		expect(said).toEqual(["told"]);
		second.unload();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBe(OTHER_VIEW);
		expect(t.embeds.embedByExtension.deck).toBe(t.other?.mine);
	});

	it("T06 the file the embed draws is not touched by any of this", () => {
		const t = setup({ viewerFirst: true });
		const made = t.embeds.embedByExtension.deck?.({ containerEl: null as unknown as HTMLElement }, file, "");
		expect(made).toBeDefined();
	});
});

describe("T06 open tabs are not left blank", () => {
	it("T06 a tab of this plugin goes to the other plugin's view, showing the same file, when it gets the extension back", async () => {
		const tab = new FakeLeaf(VIEW, { file: "a.deck" });
		const t = setup({ viewerFirst: true }, [tab]);
		t.mine.unload();
		await later();
		expect(tab.shown).toEqual([OTHER_VIEW]);
		expect(tab.getViewState()).toEqual({ type: OTHER_VIEW, state: { file: "a.deck" } });
	});

	it("T06 a tab of the other plugin goes to this plugin's view when the other plugin is disabled", async () => {
		const tab = new FakeLeaf(OTHER_VIEW, { file: "b.deck" });
		const t = setup({ viewerFirst: true }, [tab]);
		t.other?.disable();
		await later();
		expect(tab.getViewState()).toEqual({ type: VIEW, state: { file: "b.deck" } });
	});

	it("T06 a tab of the other plugin stays while that plugin is still there", async () => {
		const tab = new FakeLeaf(OTHER_VIEW, { file: "b.deck" });
		const t = setup({ viewerFirst: true }, [tab]);
		t.views.tell();
		await later();
		expect(tab.shown).toEqual([]);
	});

	it("T06 a tab is left alone when there is no other plugin to show it in", async () => {
		const tab = new FakeLeaf(VIEW, { file: "a.deck" });
		const t = setup({ viewerFirst: false }, [tab]);
		t.mine.unload();
		await later();
		expect(tab.shown).toEqual([]);
	});

	it("T06 a tab that cannot be switched does not stop the hand-over", async () => {
		const tab = new FakeLeaf(VIEW, { file: "a.deck" });
		tab.setViewState = () => Promise.reject(new Error("gone"));
		const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const t = setup({ viewerFirst: true }, [tab]);
		t.mine.unload();
		await later();
		await later();
		expect(t.views.getTypeByExtension("deck")).toBe(OTHER_VIEW);
		expect(errors).toHaveBeenCalled();
	});
	it("T06 a note with an embed this plugin drew is built again when the extension goes back to the other plugin", async () => {
		const note = new FakeNote("ours");
		const t = setup({ viewerFirst: true }, [note]);
		t.mine.unload();
		expect(note.rebuilt).toBe(0);
		await later();
		expect(note.rebuilt).toBe(1);
	});

	it("T06 a note whose embed the other plugin drew is built again once, when that plugin is gone", async () => {
		const note = new FakeNote("foreign");
		const t = setup({ viewerFirst: true }, [note]);
		t.views.tell();
		await later();
		expect(note.rebuilt).toBe(0);
		t.other?.disable();
		await later();
		t.views.tell();
		await later();
		expect(note.rebuilt).toBe(1);
	});

	it("T06 a note with this plugin's own embed is left alone when the other plugin is disabled", async () => {
		const note = new FakeNote("ours");
		const t = setup({ viewerFirst: true }, [note]);
		t.other?.disable();
		await later();
		expect(note.rebuilt).toBe(0);
	});

	it("T06 a note is left alone when the extension has nowhere to go back to", async () => {
		const note = new FakeNote("ours");
		const t = setup({ viewerFirst: false }, [note]);
		t.mine.unload();
		await later();
		expect(note.rebuilt).toBe(0);
	});
});
