import type { Component, Plugin, TFile } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { registerEmbeds, type EmbedCreator } from "../../src/shell/host-internals";

// T04: the embed table is shared with whatever plugin drew .deck embeds before this one. The
// acceptance item itself (an embed in a note is drawn after the old viewer is disabled) is checked
// in Obsidian; these tests guard how this plugin takes the table over and what it does when the
// previous holder lets go of it.

/** The registry as Obsidian 1.13.7 has it: a plain table, refusing a second creator for an extension. */
class FakeRegistry {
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

/** The plugin side: the cleanups `register()` collected, run in the reverse order like Obsidian. */
function fakePlugin(registry: FakeRegistry | undefined) {
	const cleanups: Array<() => void> = [];
	const plugin = { app: { embedRegistry: registry }, register: (fn: () => void) => void cleanups.push(fn) } as unknown as Plugin;
	return { plugin, unload: () => { for (const fn of cleanups.reverse()) fn(); cleanups.length = 0; } };
}

/** A distinct creator each call; the name only shows up in failure messages. */
const creator = (name: string): EmbedCreator => Object.defineProperty(() => ({}) as Component, "name", { value: name });
const file = {} as TFile;

/** A plugin that registered `.deck` embeds first, as the viewer does: its cleanup removes the extension. */
function formerHolder(registry: FakeRegistry, former: EmbedCreator) {
	registry.registerExtension("deck", former);
	return { disable: () => registry.unregisterExtension("deck") };
}

describe("T04 embeds survive the plugin that held the extension before", () => {
	it("T04 the embeds are still drawn after the former holder is disabled", () => {
		const registry = new FakeRegistry();
		const ours = creator("ours");
		const viewer = formerHolder(registry, creator("viewer"));
		expect(registerEmbeds(fakePlugin(registry).plugin, "deck", ours)).toBe(true);
		expect(registry.embedByExtension.deck).toBe(ours);
		viewer.disable();
		expect(registry.isExtensionRegistered("deck")).toBe(true);
		expect(registry.embedByExtension.deck).toBe(ours);
		expect(registry.embedByExtension.deck?.({ containerEl: null as unknown as HTMLElement }, file, "")).toBeDefined();
	});

	it("T04 a former holder that is gone is not given the extension back when this plugin unloads", () => {
		const registry = new FakeRegistry();
		const viewer = formerHolder(registry, creator("viewer"));
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		viewer.disable();
		mine.unload();
		expect(registry.isExtensionRegistered("deck")).toBe(false);
	});

	it("T04 a former holder that is still there gets the extension back when this plugin unloads", () => {
		const registry = new FakeRegistry();
		const former = creator("viewer");
		formerHolder(registry, former);
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		mine.unload();
		expect(registry.embedByExtension.deck).toBe(former);
	});

	it("T04 unloading takes the registry back to how it was: no wrapper left, other extensions untouched", () => {
		const registry = new FakeRegistry();
		formerHolder(registry, creator("viewer"));
		registry.registerExtension("pdf", creator("pdf"));
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		registry.unregisterExtension("pdf");
		expect(registry.isExtensionRegistered("pdf")).toBe(false);
		mine.unload();
		expect(Object.prototype.hasOwnProperty.call(registry, "unregisterExtension")).toBe(false);
	});

	it("T04 an unload that comes after the former holder let go and then took the extension again leaves that one alone", () => {
		const registry = new FakeRegistry();
		const viewer = formerHolder(registry, creator("viewer"));
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		viewer.disable();
		mine.unload();
		const later = creator("later");
		registry.registerExtension("deck", later);
		expect(registry.embedByExtension.deck).toBe(later);
	});

	it("T04 unloading still hands the extension back when another plugin wrapped the registry after this one", () => {
		const registry = new FakeRegistry();
		const former = creator("viewer");
		formerHolder(registry, former);
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		const inner = registry.unregisterExtension.bind(registry);
		registry.unregisterExtension = (ext: string) => inner(ext);
		mine.unload();
		expect(registry.embedByExtension.deck).toBe(former);
	});

	it("T04 with no former holder the registry is not touched beyond the registration", () => {
		const registry = new FakeRegistry();
		const mine = fakePlugin(registry);
		registerEmbeds(mine.plugin, "deck", creator("ours"));
		expect(Object.prototype.hasOwnProperty.call(registry, "unregisterExtension")).toBe(false);
		mine.unload();
		expect(registry.isExtensionRegistered("deck")).toBe(false);
	});

	it("T04 without an embed registry the plugin says so and carries on", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect(registerEmbeds(fakePlugin(undefined).plugin, "deck", creator("ours"))).toBe(false);
		expect(warn).toHaveBeenCalledTimes(1);
		warn.mockRestore();
	});
});
