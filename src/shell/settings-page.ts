/* What the settings page says and does, free of the Obsidian classes: the definitions Obsidian 1.13 reads
 * (settings-defs.ts), how a changed value is stored, and the older way of drawing the page with `Setting`
 * for versions that do not read definitions. settings-tab.ts puts them into a tab class. */
import type { AbstractInputSuggest, App, Setting, TFolder, TextComponent } from "obsidian";
import { exportFolderProblem } from "./export-folder";
import { EXPORT_LOCATIONS, type SettingsStore } from "./settings";
import type { SettingDef } from "./settings-defs";
import { settingsStringsFor, type SettingsStrings } from "./settings-i18n";

/** The Obsidian classes the older drawing needs. */
export interface DrawApi {
	readonly Setting: typeof Setting;
	readonly AbstractInputSuggest: typeof AbstractInputSuggest;
}

export class SettingsPage {
	readonly t: SettingsStrings;

	constructor(
		lang: string,
		private readonly store: SettingsStore,
		private readonly configDir: () => string,
	) {
		this.t = settingsStringsFor(lang);
	}

	/** The reason `raw` cannot be the export folder, in the interface language; "" when it can. */
	problemText(raw: string): string {
		const configDir = this.configDir();
		const p = exportFolderProblem(raw, configDir);
		return p ? this.t.problem(p, configDir) : "";
	}

	locationOptions(): Record<string, string> {
		return { attachment: this.t.locAttachment, beside: this.t.locBeside, folder: this.t.locFolder };
	}

	folderOff(): boolean {
		return this.store.value.exportLocation !== "folder";
	}

	definitions(): SettingDef[] {
		const t = this.t;
		return [
			{
				name: t.exportLocation,
				desc: t.exportLocationDesc,
				aliases: t.aliases,
				control: { type: "dropdown", key: "exportLocation", options: this.locationOptions() },
			},
			{
				name: t.exportFolder,
				desc: t.exportFolderDesc,
				aliases: t.aliases,
				control: { type: "folder", key: "exportFolder", placeholder: t.exportFolderExample, validate: (v) => this.problemText(v), disabled: () => this.folderOff() },
			},
			{
				name: t.confirmMerge,
				desc: t.confirmMergeDesc,
				aliases: t.mergeAliases,
				control: { type: "toggle", key: "confirmMerge" },
			},
		];
	}

	value(key: string): unknown {
		const s = this.store.value;
		return key === "exportLocation" ? s.exportLocation : key === "exportFolder" ? s.exportFolder : key === "confirmMerge" ? s.confirmMerge : undefined;
	}

	/** Stores a change. A value that is not acceptable is ignored: the page checks first, this is the second check. */
	async set(key: string, value: unknown): Promise<void> {
		try {
			if (key === "exportLocation") {
				const location = EXPORT_LOCATIONS.find((l) => l === value);
				if (location) await this.store.update({ exportLocation: location });
			} else if (key === "exportFolder" && typeof value === "string" && !this.problemText(value)) {
				await this.store.update({ exportFolder: value });
			} else if (key === "confirmMerge" && typeof value === "boolean") {
				await this.store.update({ confirmMerge: value });
			}
		} catch (e) {
			console.error("[deckjson] cannot save the settings", e);
		}
	}

	/** Draws the page for Obsidian versions before 1.13 (and whenever the definitions are not used). */
	draw(api: DrawApi, app: App, container: HTMLElement): void {
		const t = this.t;
		container.replaceChildren();
		let folderText: TextComponent | null = null;
		new api.Setting(container)
			.setName(t.exportLocation)
			.setDesc(t.exportLocationDesc)
			.addDropdown((d) => d
				.addOptions(this.locationOptions())
				.setValue(this.store.value.exportLocation)
				.onChange(async (v) => {
					await this.set("exportLocation", v);
					folderText?.setDisabled(this.folderOff());
				}));
		const row = new api.Setting(container).setName(t.exportFolder).setDesc(t.exportFolderDesc);
		const reason = row.descEl.ownerDocument.createElement("div");
		reason.className = "mod-warning";
		row.descEl.appendChild(reason);
		const show = (raw: string): boolean => {
			const text = this.problemText(raw);
			reason.textContent = text;
			reason.hidden = !text;
			return !text;
		};
		const apply = async (raw: string): Promise<void> => {
			if (show(raw)) await this.set("exportFolder", raw);
		};
		row.addText((text) => {
			folderText = text;
			text.setPlaceholder(t.exportFolderExample).setValue(this.store.value.exportFolder).setDisabled(this.folderOff()).onChange(apply);
			suggestFolders(api, app, text.inputEl, (path) => {
				text.setValue(path);
				void apply(path);
			});
		});
		show(this.store.value.exportFolder);
		new api.Setting(container)
			.setName(t.confirmMerge)
			.setDesc(t.confirmMergeDesc)
			.addToggle((c) => c.setValue(this.store.value.confirmMerge).onChange((v) => this.set("confirmMerge", v)));
	}
}

/* Suggests the vault's folders while the folder field is typed in. */
function suggestFolders(api: DrawApi, app: App, input: HTMLInputElement, pick: (path: string) => void): void {
	class FolderSuggest extends api.AbstractInputSuggest<TFolder> {
		protected getSuggestions(query: string): TFolder[] {
			const q = query.toLowerCase();
			return app.vault.getAllFolders(false).filter((f) => f.path.toLowerCase().includes(q));
		}

		renderSuggestion(folder: TFolder, el: HTMLElement): void {
			el.textContent = folder.path;
		}
	}
	const suggest = new FolderSuggest(app, input);
	suggest.onSelect((folder) => {
		suggest.close();
		pick(folder.path);
	});
}
