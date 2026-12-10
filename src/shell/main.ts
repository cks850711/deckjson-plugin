import { AbstractInputSuggest, FileView, Modal, Notice, Plugin, PluginSettingTab, Scope, Setting, getLanguage } from "obsidian";
import { DeckEmbed } from "./deck-embed";
import { registerDeckView } from "./deck-view";
import { DrawQueue } from "./draw-queue";
import { registerEmbeds } from "./host-internals";
import { createKit } from "./kit";
import { SettingsStore } from "./settings";
import { createSettingsTabClass } from "./settings-tab";
import { saveVaultOf } from "./vault-port";

const DECK_EXT = "deck";

export default class DeckJsonPlugin extends Plugin {
	override async onload(): Promise<void> {
		const settings = await SettingsStore.open({
			load: () => this.loadData() as Promise<unknown>,
			save: (data) => this.saveData(data),
		});
		const queue = new DrawQueue(
			() => new Promise((resolve) => window.setTimeout(resolve, 0)),
			(e) => console.error("[deckjson] embed draw failed", e),
		);
		const live = new Set<DeckEmbed>();
		this.register(() => {
			queue.stop();
			for (const embed of Array.from(live)) embed.unload();
		});
		const SettingsTab = createSettingsTabClass({ PluginSettingTab, Setting, AbstractInputSuggest, getLanguage });
		this.addSettingTab(new SettingsTab(this.app, this, settings));
		const kit = createKit({ Modal, Notice, app: this.app, getLanguage, vault: saveVaultOf(this.app) });
		this.register(() => kit.dispose());
		registerDeckView(this, { FileView, Scope, getLanguage, settings, kit });
		registerEmbeds(this, DECK_EXT, (ctx, file, subpath) => new DeckEmbed({ app: this.app, queue, live }, ctx.containerEl, file, subpath));
	}
}
