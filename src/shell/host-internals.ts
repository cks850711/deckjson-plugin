/* The one place that reaches Obsidian internals not in its published API. Each is read through a
 * narrow interface and checked before use; when a check fails the feature is skipped and the rest of
 * the plugin works.
 *
 * app.embedRegistry: embeds of a file type (![[file.ext]]) are drawn by whoever registered that
 * extension there; Obsidian's own PDF and canvas embeds use it, and so do several published plugins.
 * For each embed Obsidian calls the creator with the embed's element, the file and the subpath
 * ("#page=3"), adds the returned component to the note, and calls its loadFile(). The size alias
 * (|600) is not passed; Obsidian sets it as a width attribute on the element after loadFile
 * (measured 2026-08 in an earlier read-only viewer). */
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
 */
export function registerEmbeds(plugin: Plugin, ext: string, create: EmbedCreator): boolean {
	const registry = embedRegistry(plugin.app);
	if (!registry) {
		console.warn(`[deckjson] this version of Obsidian has no embed registry; .${ext} embeds are not drawn`);
		return false;
	}
	let former: EmbedCreator | undefined;
	if (registry.isExtensionRegistered(ext)) {
		former = creatorOf(registry, ext);
		registry.unregisterExtension(ext);
		console.warn(`[deckjson] .${ext} embeds were registered by another plugin; this plugin draws them now`);
	}
	registry.registerExtension(ext, create);
	plugin.register(() => {
		/* Without the table, a registered extension is taken to be still ours. */
		const now = creatorOf(registry, ext);
		if (registry.isExtensionRegistered(ext) && (now === undefined || now === create)) registry.unregisterExtension(ext);
		if (former && !registry.isExtensionRegistered(ext)) registry.registerExtension(ext, former);
	});
	return true;
}
