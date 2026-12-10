/* What a deck tab's view adds for the PowerPoint export (F07): the header button and the one-at-a-time run.
 * Kept out of saving-view.ts, which has the size limit of a function to keep to. */
import type { FileView, Plugin } from "obsidian";
import type { Deck } from "../core/model/types";
import { dialogStringsFor } from "./dialog-i18n";
import { exportDeck } from "./export-pptx";
import type { ShellKit } from "./kit";
import { DEFAULT_SETTINGS, type SettingsStore } from "./settings";

export interface ExportApi {
	readonly kit?: ShellKit;
	/** The export setting is read from here at each export; without it the defaults are used. */
	readonly settings?: Pick<SettingsStore, "value">;
}

/** What one export needs from the tab as it is now. `deck` is null when the tab shows none. */
export interface ExportTarget {
	deck: Deck | null;
	deckPath: string | null;
	doc: Document;
}

/** Adds the header button to a view; a host whose view has no addAction (a test stand-in) gets none. */
export function addExportButton(view: object, kit: ShellKit | undefined, click: () => void): void {
	const host = view as { addAction?: (icon: string, title: string, click: () => void) => unknown };
	if (kit) host.addAction?.call(view, "download", dialogStringsFor(kit.lang()).exportCommand, click);
}

/** Runs one export; while it runs a second request only says so. `busy` belongs to the view. */
export async function runExport(api: ExportApi, busy: { on: boolean }, target: ExportTarget): Promise<void> {
	const kit = api.kit;
	if (!kit) return;
	const s = dialogStringsFor(kit.lang());
	if (target.deck === null) return kit.notice(s.nothingToExport);
	if (busy.on) return kit.notice(s.exportBusy);
	busy.on = true;
	try {
		await exportDeck({ kit, setting: api.settings?.value ?? DEFAULT_SETTINGS, deckPath: target.deckPath, doc: target.doc, deck: target.deck });
	} finally {
		busy.on = false;
	}
}

/** The command "Export to PowerPoint": offered only while the active view is a deck tab (the one of `viewType`). It is
 *  registered apart from the view's own commands (deck-view.ts) so that those stay what they were. */
export function registerExportCommand(plugin: Plugin, api: { FileView: typeof FileView; kit: ShellKit }, viewType: string): void {
	plugin.addCommand({
		id: "export-pptx",
		name: dialogStringsFor(api.kit.lang()).exportCommand,
		checkCallback: (checking) => {
			const view = plugin.app.workspace.getActiveViewOfType(api.FileView);
			const exporter = view as unknown as { exportPptx?: () => Promise<void> } | null;
			const ok = view !== null && view.getViewType() === viewType && typeof exporter?.exportPptx === "function";
			if (ok && !checking) void exporter?.exportPptx?.();
			return ok;
		},
	});
}
