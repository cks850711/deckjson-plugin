/* The plugin's own settings and where they are kept (the plugin's data file). Free of Obsidian: the
 * file is reached through `SettingsPersist`, so this runs in Node.
 *
 * What is in it:
 *  - exportLocation, exportFolder: where files the editor makes are written (the settings page);
 *  - confirmMerge: ask before merging table cells hides text (K69);
 *  - grid: the editor's grid settings as the editor last reported them (K30), given back as
 *    `settings.grid` when an editor is mounted;
 *  - profile: the settings a new deck starts from (K37), given back as `settings.profile`.
 *
 * The data file may hold anything (an older version, a hand edit), so each field is read on its own and
 * a bad one is replaced by its default. The file keeps the two export fields the previous version of the
 * plugin wrote, so its data is read as it is. */
import { normGrid, type GridSettings } from "../core/model/grid";
import { FALLBACK_PROFILE_DEFAULTS, normProfile, type Profile } from "../core/model/profile";
import type { EditorSettings } from "../editor/types";

/** "attachment" follows Obsidian's own attachment location, "beside" is the deck's folder, "folder" the one in exportFolder. */
export type ExportLocation = "attachment" | "beside" | "folder";
export const EXPORT_LOCATIONS: readonly ExportLocation[] = ["attachment", "beside", "folder"];

export interface PluginSettings {
	exportLocation: ExportLocation;
	/** Used only when exportLocation is "folder"; kept as typed. */
	exportFolder: string;
	/** Ask before merging cells when text would be hidden. */
	confirmMerge: boolean;
	grid: GridSettings | null;
	profile: Profile | null;
}

export const DEFAULT_SETTINGS: Readonly<PluginSettings> = { exportLocation: "attachment", exportFolder: "", confirmMerge: false, grid: null, profile: null };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The settings in whatever the data file held. */
export function readSettings(data: unknown): PluginSettings {
	const d = isRecord(data) ? data : {};
	const location = EXPORT_LOCATIONS.find((l) => l === d.exportLocation) ?? DEFAULT_SETTINGS.exportLocation;
	const profile = isRecord(d.profile) && d.profile.format === "deckjson-profile" ? normProfile(d.profile, FALLBACK_PROFILE_DEFAULTS) : null;
	return {
		exportLocation: location,
		exportFolder: typeof d.exportFolder === "string" ? d.exportFolder : DEFAULT_SETTINGS.exportFolder,
		confirmMerge: d.confirmMerge === true,
		grid: isRecord(d.grid) ? normGrid(d.grid) : null,
		profile,
	};
}

/** The document written to the data file: the grid, the profile and a switch that is on only when there are some. */
export function storedForm(s: PluginSettings): Record<string, unknown> {
	const doc: Record<string, unknown> = { exportLocation: s.exportLocation, exportFolder: s.exportFolder };
	if (s.confirmMerge) doc.confirmMerge = true;
	if (s.grid) doc.grid = { ...s.grid };
	if (s.profile) doc.profile = s.profile;
	return doc;
}

/** The plugin's data file (`loadData` and `saveData` of the Obsidian plugin). */
export interface SettingsPersist {
	load(): Promise<unknown>;
	save(data: unknown): Promise<void>;
}

/** Keeps the settings in memory and in the data file. Writes happen one at a time, each with the settings
 *  as they are when its turn comes, so a burst of changes (dragging a grid size) ends with the last one. */
export class SettingsStore {
	private cur: PluginSettings;
	private chain: Promise<void> = Promise.resolve();

	private constructor(
		private readonly persist: SettingsPersist,
		initial: PluginSettings,
	) {
		this.cur = initial;
	}

	/** Reads the data file; a file that cannot be read gives the defaults (and is not written over until something changes). */
	static async open(persist: SettingsPersist): Promise<SettingsStore> {
		try {
			return new SettingsStore(persist, readSettings(await persist.load()));
		} catch (e) {
			console.error("[deckjson] cannot read the settings, using the defaults", e);
			return new SettingsStore(persist, readSettings(null));
		}
	}

	get value(): Readonly<PluginSettings> {
		return this.cur;
	}

	/** What an editor is mounted with: only the parts that are set, as copies. The switch is read when it is
	 *  needed, so a change on the settings page reaches the decks that are open. */
	editorSettings(): EditorSettings {
		const now = (): PluginSettings => this.cur;
		const out: Record<string, unknown> = {
			get confirmMerge() {
				return now().confirmMerge || undefined;
			},
		};
		if (this.cur.grid) out.grid = { ...this.cur.grid };
		if (this.cur.profile) out.profile = JSON.parse(JSON.stringify(this.cur.profile)) as unknown;
		return out;
	}

	/** Changes settings of the settings page and writes them; rejects when the write fails (the change stays in memory). */
	update(patch: Partial<Pick<PluginSettings, "exportLocation" | "exportFolder" | "confirmMerge">>): Promise<void> {
		this.cur = { ...this.cur, ...patch };
		return this.flush();
	}

	/** The editor's grid settings changed (`services.saveGrid`). */
	saveGrid(grid: GridSettings): void {
		this.cur = { ...this.cur, grid: normGrid(grid) };
		this.flush().catch((e: unknown) => console.error("[deckjson] cannot save the grid settings", e));
	}

	/** Keeps `profile` as the settings a new deck starts from, or forgets them when null. False when it could not be written. */
	async rememberProfile(profile: Profile | null): Promise<boolean> {
		const before = this.cur;
		this.cur = { ...this.cur, profile: profile ? normProfile(profile, FALLBACK_PROFILE_DEFAULTS) : null };
		try {
			await this.flush();
			return true;
		} catch (e) {
			console.error("[deckjson] cannot save the new-deck settings", e);
			this.cur = { ...this.cur, profile: before.profile };
			return false;
		}
	}

	/** Resolves when every write started so far is finished (failed ones included). */
	async idle(): Promise<void> {
		await this.chain;
	}

	private flush(): Promise<void> {
		const run = this.chain.then(() => this.persist.save(storedForm(this.cur)));
		this.chain = run.catch(() => undefined);
		return run;
	}
}
