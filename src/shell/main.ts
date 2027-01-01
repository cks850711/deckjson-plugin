import { AbstractInputSuggest, FileView, Modal, Notice, Platform, Plugin, PluginSettingTab, Scope, Setting, WorkspaceLeaf, getLanguage } from "obsidian";
import { claimDeckFiles } from "./claim-deck";
import { DeckEmbed } from "./deck-embed";
import { VIEW_TYPE_DECK, registerDeckView } from "./deck-view";
import { registerExportCommand } from "./export-run";
import { draggedImages } from "./dragged-image";
import { MediaStore } from "./doc-videos";
import { DrawQueue } from "./draw-queue";
import { dialogStringsFor } from "./dialog-i18n";
import { followRenames } from "./follow-renames";
import { createKit } from "./kit";
import { startLeftovers } from "./leftover-host";
import { registerNewDeck } from "./new-deck";
import { DeckTabs, interceptOpens } from "./one-tab";
import { releaseStyles } from "./release-styles";
import { SettingsStore } from "./settings";
import { createSettingsTabClass } from "./settings-tab";
import { saveVaultOf } from "./vault-port";
import { keyHolder, registerPresentCommand } from "./present-host";
import { FolderCopyStore } from "./working-copy";

const DECK_EXT = "deck";

export default class DeckJsonPlugin extends Plugin {
	override async onload(): Promise<void> {
		/* Registered first so that it runs last: after the tabs and embeds that draw slides are gone. */
		this.register(() => releaseStyles(this.app.workspace));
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
		const kit = createKit({
			Modal, Notice, app: this.app, getLanguage, vault: saveVaultOf(this.app),
			draggedImage: draggedImages(this.app, () => Platform.isMacOS),
			mainDoc: () => this.app.workspace.rootSplit.doc,
			holdKeys: keyHolder(this.app, Scope),
			openLink: (url) => void window.open(url),
		});
		this.register(() => kit.dispose());
		/* Unsaved edits are kept in the plugin's own folder, next to data.json (W05). */
		const recoveryDir = `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/recovery`;
		const copies = new FolderCopyStore(this.app.vault.adapter, recoveryDir, undefined, {
			free: (path) => this.app.vault.getAbstractFileByPath(path) === null,
			kept: (path, at) => kit.notice(dialogStringsFor(kit.lang()).copyKeptOnRename(path, at)),
		});
		followRenames(this, copies);
		const media = new MediaStore();
		const timers = { set: (fn: () => void, ms: number) => window.setTimeout(fn, ms), clear: (handle: unknown) => window.clearTimeout(handle as number) };
		/* One tab per deck (F08). This replaces WorkspaceLeaf.setViewState on the class until the plugin unloads: it is
		   the only point every way of opening passes before the tab's own content is gone (one-tab.ts). */
		const tabs = new DeckTabs(this.app.workspace, VIEW_TYPE_DECK, (fn) => window.setTimeout(fn, 0));
		this.register(interceptOpens(WorkspaceLeaf.prototype, tabs));
		this.registerEvent(this.app.workspace.on("layout-change", () => tabs.sweep()));
		this.app.workspace.onLayoutReady(() => tabs.sweep());
		registerDeckView(this, { FileView, Scope, getLanguage, settings, kit, docs: { copies, timers, media }, tabs, claimsExtension: true });
		registerExportCommand(this, { FileView, kit }, VIEW_TYPE_DECK);
		registerPresentCommand(this, { FileView, kit }, VIEW_TYPE_DECK);
		registerNewDeck(this, { kit, settings, win: window });
		startLeftovers(this, kit, recoveryDir, copies, media);
		claimDeckFiles(this, {
			ext: DECK_EXT,
			viewType: VIEW_TYPE_DECK,
			create: (ctx, file, subpath) => new DeckEmbed({ app: this.app, queue, live }, ctx.containerEl, file, subpath),
			tell: () => kit.notice(dialogStringsFor(kit.lang()).takenOver),
		});
	}
}
