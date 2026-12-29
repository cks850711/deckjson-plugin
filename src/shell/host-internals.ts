/* The one place that reaches Obsidian internals not in its published API. Each is read through a
 * narrow interface and checked before use; when a check fails the feature is skipped and the rest of
 * the plugin works.
 *
 * app.embedRegistry: embeds of a file type (![[file.ext]]) are drawn by whoever registered that
 * extension there; Obsidian's own PDF and canvas embeds use it, and so do several published plugins.
 * For each embed Obsidian calls the creator with the embed's element, the file and the subpath
 * ("#page=3"), adds the returned component to the note, and calls its loadFile(). The size alias
 * (|600) is not passed; Obsidian sets it as a width attribute on the element after loadFile
 * (measured 2026-08 in an earlier read-only viewer).
 *
 * app.dragManager: what is being dragged inside Obsidian (K90). The published API has nothing for a
 * drag onto a view of one's own, and the drag itself carries only text. Obsidian's file list puts
 * {type: "file", file} or {type: "files", files} into its `draggable` when a drag starts and clears it
 * when the drag has ended (read in 1.13.7's code, 2026-12-30; in the running program only the
 * property itself was looked at, not a drag). */
import type { App, Component, Plugin, TFile } from "obsidian";

export interface EmbedContext {
	readonly containerEl: HTMLElement;
}

export type EmbedCreator = (ctx: EmbedContext, file: TFile, subpath: string) => Component;

interface EmbedRegistry {
	isExtensionRegistered(ext: string): boolean;
	registerExtension(ext: string, create: EmbedCreator): void;
	unregisterExtension(ext: string): void;
}

function embedRegistry(app: App): EmbedRegistry | null {
	const r = (app as unknown as { embedRegistry?: Partial<EmbedRegistry> }).embedRegistry;
	return r && typeof r.registerExtension === "function" && typeof r.unregisterExtension === "function"
		&& typeof r.isExtensionRegistered === "function" ? (r as EmbedRegistry) : null;
}

/** The files and folders being dragged inside Obsidian, as it holds them: not checked in any way. Empty when
 *  nothing is, when it is something else (a link, a heading), or when there is no such property. */
export function draggedFiles(app: App): readonly unknown[] {
	const manager = (app as unknown as { dragManager?: { draggable?: unknown } | null }).dragManager;
	const dragged = manager?.draggable as { type?: unknown; file?: unknown; files?: unknown } | null | undefined;
	if (dragged?.type === "file") return [dragged.file];
	return dragged?.type === "files" && Array.isArray(dragged.files) ? (dragged.files as unknown[]) : [];
}

/* The registry's table of creators by extension, used only to give an extension back to the plugin
   that had it before. Optional: without it, nothing is given back. */
function creatorOf(registry: EmbedRegistry, ext: string): EmbedCreator | undefined {
	const table = (registry as unknown as { embedByExtension?: unknown }).embedByExtension;
	if (!table || typeof table !== "object") return undefined;
	const c = (table as Record<string, unknown>)[ext];
	return typeof c === "function" ? (c as EmbedCreator) : undefined;
}

/**
 * Makes `create` draw the embeds of `.ext` files until the plugin unloads. Obsidian refuses a second
 * registration of an extension with an exception (measured 2026-10-21, Obsidian 1.13.7), so an
 * existing one is taken down first and given back on unload. Returns false when the registry is not
 * there.
 *
 * The plugin that held the extension before still has its own cleanup, which removes the extension
 * by name when that plugin is disabled (measured 2026-12-10 with the viewer this plugin replaces:
 * disabling it emptied the table and no embed was drawn until this plugin was reloaded). While this
 * plugin draws the embeds, that call is dropped and the former holder is not given the extension
 * back, because it has gone. The wrapper is an own property of the registry and is removed again on
 * unload.
 */
export function registerEmbeds(plugin: Plugin, ext: string, create: EmbedCreator): boolean {
	return claimEmbeds(plugin, ext, create) !== null;
}

/** What `claimEmbeds` gives back. */
export interface EmbedClaim {
	/** Whether another plugin held the extension when this plugin took it. */
	readonly tookOver: boolean;
	/** Makes sure the embeds are this plugin's: registers them when nothing is registered, takes them from
	 *  another plugin that registered since. True when it took them from another plugin. */
	reclaim(): boolean;
}

/** `registerEmbeds` with a handle for taking the extension again later (T06). Null when the registry is not there. */
export function claimEmbeds(plugin: Plugin, ext: string, create: EmbedCreator): EmbedClaim | null {
	const registry = embedRegistry(plugin.app);
	if (!registry) {
		console.warn(`[deckjson] this version of Obsidian has no embed registry; .${ext} embeds are not drawn`);
		return null;
	}
	/* Without the table, a registered extension is taken to be still ours. */
	const isOurs = (): boolean => {
		const now = creatorOf(registry, ext);
		return registry.isExtensionRegistered(ext) && (now === undefined || now === create);
	};
	let former: EmbedCreator | undefined;
	let wrapper: EmbedRegistry["unregisterExtension"] | undefined;
	const original = registry.unregisterExtension.bind(registry);
	const hadOwn = Object.prototype.hasOwnProperty.call(registry, "unregisterExtension");
	const take = (): boolean => {
		let took = false;
		if (registry.isExtensionRegistered(ext) && !isOurs()) {
			former = creatorOf(registry, ext);
			original(ext);
			console.warn(`[deckjson] .${ext} embeds were registered by another plugin; this plugin draws them now`);
			took = true;
			if (!wrapper) {
				wrapper = (name: string): void => {
					if (name === ext && isOurs()) {
						former = undefined;
						return;
					}
					original(name);
				};
				registry.unregisterExtension = wrapper;
			}
		}
		if (!registry.isExtensionRegistered(ext)) registry.registerExtension(ext, create);
		return took;
	};
	const tookOver = take();
	plugin.register(() => {
		if (wrapper && registry.unregisterExtension === wrapper) {
			if (hadOwn) registry.unregisterExtension = original;
			else delete (registry as Partial<EmbedRegistry>).unregisterExtension;
		}
		wrapper = undefined;
		if (isOurs()) original(ext);
		if (former && !registry.isExtensionRegistered(ext)) registry.registerExtension(ext, former);
	});
	return { tookOver, reclaim: take };
}
