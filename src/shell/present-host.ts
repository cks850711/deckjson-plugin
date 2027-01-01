/* What Obsidian adds to the slide show (P01), which the editor runs by itself (src/editor/present.ts): the command, and
 * a scope that takes every key. Obsidian sees a key before the page does and runs its shortcut for it, so while a show
 * is on, a scope of its own without a parent lies on top: no shortcut of Obsidian or of another plugin is reached. */
import type { FileView, KeymapEventListener, Plugin, Scope } from "obsidian";
import { present, type EditorInstance } from "../editor/index";
import { dialogStringsFor } from "./dialog-i18n";
import type { ShellKit } from "./kit";

/** Hands every key to the function it is given until the function it returns is called. */
export type HoldKeys = (use: (e: KeyboardEvent) => boolean) => () => void;

interface Keys {
	readonly keymap: { pushScope(scope: Scope): void; popScope(scope: Scope): void };
}

export function keyHolder(app: Keys, ScopeClass: typeof Scope): HoldKeys {
	return (use) => {
		const scope = new ScopeClass();
		/* False: the key was used, and Obsidian does nothing more with it. */
		const listener: KeymapEventListener = (e) => (use(e) ? false : true);
		scope.register(null, null, listener);
		app.keymap.pushScope(scope);
		return () => app.keymap.popScope(scope);
	};
}

/** The command "Slide show": offered only while the active view is a deck tab (of `viewType`) that shows a deck. */
export function registerPresentCommand(plugin: Plugin, api: { FileView: typeof FileView; kit: ShellKit }, viewType: string): void {
	plugin.addCommand({
		id: "present",
		name: dialogStringsFor(api.kit.lang()).presentCommand,
		checkCallback: (checking) => {
			const view = plugin.app.workspace.getActiveViewOfType(api.FileView);
			if (view?.getViewType() !== viewType) return false;
			const ed = (view as unknown as { tab?: { editor: EditorInstance | null } | null }).tab?.editor;
			if (ed && !checking) present(ed);
			return !!ed;
		},
	});
}
