/* The plugin's page in Obsidian's settings: where exported files go (the location, and the folder when
 * it is a folder of its own), and whether merging table cells asks first. The classes it extends come in as `api` instead of an import of "obsidian",
 * whose package has no code to load outside Obsidian (as in deck-view.ts). What the page says and does is
 * in settings-page.ts; this file only hands it to Obsidian.
 *
 * Two ways to draw the same page, because minAppVersion is 1.8.7 and the settings search exists from
 * Obsidian 1.13:
 *  - getSettingDefinitions() (shapes in settings-defs.ts) is what 1.13 and later call to draw the page and
 *    to find its settings in the search; earlier versions never call it, so declaring it is all the
 *    "detection" there is. Obsidian 1.13 reads and stores the values through getControlValue() and
 *    setControlValue(), which are overridden here so every value goes through the same checks.
 *  - display() draws it with `Setting` for the versions that do not know the definitions (1.13 itself
 *    ignores display() while the definitions are not empty).
 * Both keep the folder setting in the page when the location is not a folder, only switched off: a setting
 * that is hidden cannot be found by the search. Both refuse a folder name the file system would refuse
 * (F03): the reason is shown while it is typed and the name is not stored. */
import type { App, Plugin, PluginSettingTab } from "obsidian";
import type { SettingsStore } from "./settings";
import type { SettingDef } from "./settings-defs";
import { SettingsPage, type DrawApi } from "./settings-page";

/** The parts of the Obsidian API the page needs. */
export interface SettingsApi extends DrawApi {
	readonly PluginSettingTab: typeof PluginSettingTab;
	getLanguage(): string;
}

export function createSettingsTabClass(api: SettingsApi) {
	return class DeckSettingTab extends api.PluginSettingTab {
		private readonly page: SettingsPage;

		constructor(app: App, plugin: Plugin, store: SettingsStore) {
			super(app, plugin);
			this.page = new SettingsPage(api.getLanguage(), store, () => this.app.vault.configDir);
		}

		getSettingDefinitions(): SettingDef[] {
			return this.page.definitions();
		}

		getControlValue(key: string): unknown {
			return this.page.value(key);
		}

		setControlValue(key: string, value: unknown): Promise<void> {
			return this.page.set(key, value);
		}

		display(): void {
			this.page.draw(api, this.app, this.containerEl);
		}
	};
}
