/* Makes this plugin the one that opens and embeds `.deck` files when another plugin (the old viewer)
 * already does (T06). Obsidian gives an extension one owner for tab views and one for embeds, and
 * refuses a second registration with an exception (measured 2026-10-21, Obsidian 1.13.7), so the other
 * plugin's registration is taken down first and the user is told.
 *
 * - Disabling the other plugin runs its clean-up, which removes the extension by name, ours included.
 *   Obsidian reports a change of views as "extensions-updated" (measured 2026-12-11, 1.13.7: it fires
 *   once when the other plugin is disabled, and for every registration made here); the claim is made
 *   again on the next task. The embed registry reports nothing; its removal is dropped while this plugin
 *   holds the embeds (host-internals.ts), and the same update also checks them.
 * - Enabling the other plugin while this one is there does not take anything from this one: its own
 *   registration fails first (measured 2026-12-11: the plugin ends up not enabled).
 * - When this plugin unloads it gives the extension back to the plugin it took it from, if that plugin
 *   is still there (its view type still has a creator). That is done in a task of its own: the clean-up
 *   made by registerExtensions runs after ours and would take away what was just given back (measured
 *   2026-10-23). Without a former owner, or with one that is gone, nothing is registered. */
import type { EventRef, Plugin } from "obsidian";
import { claimEmbeds, type EmbedCreator } from "./host-internals";

interface ViewRegistry {
	getTypeByExtension(ext: string): string | undefined;
	getViewCreatorByType(type: string): unknown;
	registerExtensions(exts: string[], type: string): void;
	unregisterExtensions(exts: string[]): void;
	on(name: "extensions-updated", fn: () => void): EventRef;
}

function viewRegistry(plugin: Plugin): ViewRegistry | null {
	const r = (plugin.app as unknown as { viewRegistry?: Partial<ViewRegistry> }).viewRegistry;
	return r && typeof r.getTypeByExtension === "function" && typeof r.getViewCreatorByType === "function"
		&& typeof r.registerExtensions === "function" && typeof r.unregisterExtensions === "function"
		&& typeof r.on === "function" ? (r as ViewRegistry) : null;
}

/** A tab, as far as the hand-over needs it. */
interface Leaf {
	getViewState(): { type: string; state?: unknown };
	setViewState(state: { type: string; state?: unknown }): Promise<unknown>;
}

/** The tabs showing a view of `type`, with the state to show the same file in another view. Obsidian does not
 *  close a tab whose view type is unregistered (measured 2026-12-11, 1.13.7): it stays with a view that is
 *  gone, which shows nothing. */
function tabsOf(plugin: Plugin, type: string): Array<{ leaf: Leaf; state: unknown }> {
	const out: Array<{ leaf: Leaf; state: unknown }> = [];
	const ws = plugin.app.workspace as unknown as { iterateAllLeaves?: (fn: (leaf: Leaf) => void) => void } | undefined;
	ws?.iterateAllLeaves?.((leaf) => {
		const now = leaf.getViewState();
		if (now.type === type) out.push({ leaf, state: now.state });
	});
	return out;
}

function showIn(tabs: Array<{ leaf: Leaf; state: unknown }>, type: string): void {
	for (const t of tabs) {
		t.leaf.setViewState({ type, state: t.state }).catch((e: unknown) => console.error("[deckjson] could not show the tab in the other view", e));
	}
}

/** A tab showing a note. Obsidian has no event for "the embed of this extension has another owner now"; an embed
 *  drawn by a plugin that is gone stays empty until the note is built again (measured 2026-12-11, 1.13.7). */
interface Note {
	view?: { getViewType(): string; containerEl: HTMLElement };
	rebuildView?: () => unknown;
}

/** Notes with an embed of `ext` that this plugin drew (`ours`) or that someone else drew. */
function notesWithEmbeds(plugin: Plugin, ext: string, ours: boolean): Note[] {
	const selector = ours ? `.internal-embed[src*=".${ext}"]:has(.deckjson-embed)` : `.internal-embed[src*=".${ext}"]:not(:has(.deckjson-embed))`;
	const out: Note[] = [];
	const ws = plugin.app.workspace as unknown as { iterateAllLeaves?: (fn: (leaf: Note) => void) => void } | undefined;
	ws?.iterateAllLeaves?.((leaf) => {
		if (leaf.view?.getViewType() === "markdown" && leaf.view.containerEl.querySelector(selector)) out.push(leaf);
	});
	return out;
}

function rebuild(notes: Note[]): void {
	for (const n of notes) {
		try {
			n.rebuildView?.();
		} catch (e) {
			console.error("[deckjson] could not draw the note again", e);
		}
	}
}

export interface ClaimOptions {
	readonly ext: string;
	readonly viewType: string;
	readonly create: EmbedCreator;
	/** Tells the user that the extension was taken from another plugin. */
	readonly tell: () => void;
}

export function claimDeckFiles(plugin: Plugin, opts: ClaimOptions): void {
	const { ext, viewType } = opts;
	const views = viewRegistry(plugin);
	let alive = true;
	let formerView: string | undefined;
	let notesRebuilt = false;
	const claimView = (): boolean => {
		if (!views || views.getTypeByExtension(ext) === viewType) return false;
		const owner = views.getTypeByExtension(ext);
		if (owner) {
			formerView = owner;
			views.unregisterExtensions([ext]);
		}
		try {
			plugin.registerExtensions([ext], viewType);
		} catch (e) {
			console.error(`[deckjson] cannot open .${ext} files in the editor`, e);
			return false;
		}
		return owner !== undefined;
	};
	const embeds = claimEmbeds(plugin, ext, opts.create);
	const tookView = claimView();
	if (tookView || embeds?.tookOver) opts.tell();
	plugin.register(() => {
		alive = false;
		const former = formerView;
		if (!views || !former) return;
		const tabs = tabsOf(plugin, viewType);
		const notes = notesWithEmbeds(plugin, ext, true);
		window.setTimeout(() => {
			if (!views.getViewCreatorByType(former) || views.getTypeByExtension(ext)) return;
			try {
				views.registerExtensions([ext], former);
				showIn(tabs, former);
				rebuild(notes);
			} catch (e) {
				console.error(`[deckjson] could not give .${ext} back`, e);
			}
		}, 0);
	});
	if (views) {
		plugin.registerEvent(views.on("extensions-updated", () => {
			window.setTimeout(() => {
				if (!alive) return;
				const took = claimView();
				if (formerView && views && !views.getViewCreatorByType(formerView)) {
					showIn(tabsOf(plugin, formerView), viewType);
					if (!notesRebuilt) rebuild(notesWithEmbeds(plugin, ext, false));
					notesRebuilt = true;
				}
				if (embeds?.reclaim() || took) opts.tell();
			}, 0);
		}));
	}
}
