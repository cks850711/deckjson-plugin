/* Loads src/shell/main.ts in a test. It and deck-embed.ts are the files that take classes from "obsidian", a package of
 * types without code, which the test runner refuses to resolve even when it is mocked. So the entry alone is compiled
 * here and given stand-ins for those classes and an empty DeckEmbed; everything else it imports is the same module the
 * test itself gets. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileFunction } from "node:vm";
import ts from "typescript";
import { vi } from "vitest";
import { FakeModal, FakeNotice } from "./dialog-fakes";

class Empty {}

class Plugin {
	readonly undo: (() => void)[] = [];
	constructor(readonly app: unknown, readonly manifest: unknown) {}
	loadData = (): Promise<unknown> => Promise.resolve(null);
	saveData = (): Promise<void> => Promise.resolve();
	register(fn: () => void): void {
		this.undo.push(fn);
	}
	registerEvent(): void {}
	addSettingTab(): void {}
	addCommand(): void {}
	registerView(): void {}
	registerExtensions(): void {}
}

const obsidian = {
	Plugin, Modal: FakeModal, Notice: FakeNotice, AbstractInputSuggest: Empty, FileView: Empty, PluginSettingTab: Empty, Scope: Empty, Setting: Empty,
	WorkspaceLeaf: class {
		setViewState(): Promise<void> {
			return Promise.resolve();
		}
	},
	getLanguage: () => "zh-TW",
};

export interface LoadedPlugin {
	/** What the plugin registered to be undone when it unloads. */
	readonly undo: (() => void)[];
	onload(): Promise<void>;
}

export async function pluginClass(): Promise<new (app: unknown, manifest: unknown) => LoadedPlugin> {
	const source = readFileSync(join(process.cwd(), "src/shell/main.ts"), "utf8");
	const modules = new Map<string, unknown>([["obsidian", obsidian], ["./deck-embed", { DeckEmbed: Empty }]]);
	for (const [, name = ""] of source.matchAll(/from "\.\/([\w-]+)"/g)) {
		if (!modules.has(`./${name}`)) modules.set(`./${name}`, await vi.importActual(`../../src/shell/${name}.ts`));
	}
	const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
	const out: { default?: unknown } = {};
	const run = compileFunction(outputText, ["exports", "require"]) as (exports: object, require: (name: string) => unknown) => void;
	run(out, (name) => modules.get(name));
	return out.default as new (app: unknown, manifest: unknown) => LoadedPlugin;
}
