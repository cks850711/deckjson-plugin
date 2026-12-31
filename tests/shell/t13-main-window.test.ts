// @vitest-environment happy-dom
/* T13: the plugin as main.ts puts it together tells the editor which window is the main one. Without that a picture
 * dropped beside the text that is edited in a pop-out window does nothing. */
import { Window } from "happy-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as kits from "../../src/shell/kit";
import { editorServices } from "../../src/shell/services";
import { CopyFolder } from "./copy-folder";
import { resetFakes } from "./dialog-fakes";
import { pluginClass, type LoadedPlugin } from "./load-main";

let plugin: LoadedPlugin | null = null;
afterEach(() => {
	for (const fn of plugin?.undo.reverse() ?? []) fn();
	resetFakes();
	vi.restoreAllMocks();
});

it("T13 a tab is in a pop-out window when its document is not the one of the main window", async () => {
	const createKit = vi.spyOn(kits, "createKit");
	const main = new Window().document as unknown as Document;
	const app = {
		vault: { adapter: new CopyFolder(), configDir: "conf", on: () => ({}), getAbstractFileByPath: () => null, getFileByPath: () => null },
		workspace: { rootSplit: { doc: main }, on: () => ({}), onLayoutReady: (fn: () => void) => fn(), layoutReady: true, activeLeaf: null, iterateAllLeaves: () => undefined, getLeavesOfType: () => [], containerEl: document.body },
	};
	plugin = new (await pluginClass())(app, { id: "deckjson", dir: "conf/plugins/deckjson" });
	await plugin.onload();
	const kit = createKit.mock.results[0]?.value as kits.ShellKit;
	const popout = (doc: Document): unknown => editorServices(undefined, kit, { doc: () => doc, deckPath: () => null }).services.inPopout?.();
	expect([popout(main), popout(document)]).toEqual([false, true]);
});
