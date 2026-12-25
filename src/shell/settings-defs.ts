/* The shape of the setting definitions Obsidian 1.13 and later read from a settings tab
 * (`getSettingDefinitions()`), declared here because the installed `obsidian` typings stop at 1.8.7,
 * the lowest version this plugin supports (minAppVersion). Only the part this page uses.
 *
 * Where the shapes come from: the published `obsidian` package 1.13.1 (`obsidian.d.ts`,
 * `SettingDefinitionControl`, `SettingDropdownControl`, `SettingFolderControl`, all `@since 1.13.0`),
 * checked against the app code of Obsidian 1.13.7: `SettingTab.update()` stores the result in
 * `settingItems` when the tab is added, the settings search indexes each definition's `name`, `desc`
 * and `aliases` (skipping `visible: false` and `searchable: false`), a control's `validate` result
 * that is not empty is shown under the setting and the value is not stored, and `disabled` is
 * re-evaluated after every change. Versions before 1.13 never call any of this and use `display()`. */

type Flag = boolean | (() => boolean);

interface ControlBase {
	/** Passed to the tab's `getControlValue` and `setControlValue`. */
	key: string;
	/** A non-empty answer is shown as the reason and the change is not stored. */
	validate?: (value: string) => string;
	disabled?: Flag;
}

export interface DropdownControl extends ControlBase {
	type: "dropdown";
	options: Record<string, string>;
}

export interface FolderControl extends ControlBase {
	type: "folder";
	placeholder?: string;
}

export interface ToggleControl extends ControlBase {
	type: "toggle";
}

export interface SettingDef {
	name: string;
	desc?: string;
	/** More words the settings search matches. */
	aliases?: string[];
	searchable?: Flag;
	visible?: Flag;
	control: DropdownControl | FolderControl | ToggleControl;
}
