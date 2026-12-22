/* Writes the deck of a tab into the vault as a .pptx (F07), free of Obsidian so it runs in Node.
 *
 * The file goes where the export setting says (F03 rules, via saveIntoVault). A name that is taken is not
 * asked about: the new file is numbered ("talk 1.pptx"), the same rule every other file the plugin writes
 * follows (W04). Asking "replace, save under another name, or cancel" was left out on purpose: an export is
 * made again and again while a deck is worked on, a question each time is tiresome, and a number loses
 * nothing; the notice names the path that was written.
 *
 * Nothing here writes the deck or changes it: the deck is the copy the tab gives out (currentDeck()). */
import type { ExportOptions, ExportProblem, ExportResult } from "../core/export/pptx";
import { exportPptx } from "../core/export/pptx";
import { countRiskLinks } from "../core/model/link-scan";
import { dialogStringsFor, type DegradedCounts } from "./dialog-i18n";
import type { ShellKit } from "./kit";
import { SaveProblem, safeSaveName, saveIntoVault } from "./save-file";
import { reasonOf } from "./services";
import type { PluginSettings } from "./settings";

export interface ExportJob {
	kit: Pick<ShellKit, "notice" | "lang" | "vault">;
	setting: Pick<PluginSettings, "exportLocation" | "exportFolder">;
	/** The vault path of the deck file; null when the tab has none. */
	deckPath: string | null;
	/** The document the export draws tables and charts in (the tab's own window). */
	doc: Document;
	deck: unknown;
	/** The export itself; tests replace it. */
	run?: (deck: unknown, options: ExportOptions) => Promise<ExportResult>;
}

/** "Notes/talk.deck" becomes "talk.pptx". */
export function exportFileName(deckPath: string | null): string {
	if (deckPath === null) return "deck.pptx";
	const base = deckPath.slice(deckPath.lastIndexOf("/") + 1);
	return `${base.replace(/\.deck$/i, "") || "deck"}.pptx`;
}

/** What the export could not write as it is, counted for the notice. A chart is one place however many problems it
 *  was reported with (a native chart that fell back, then a picture that could not be drawn); an equation is one per paragraph. */
export function degradedCounts(problems: readonly ExportProblem[]): DegradedCounts {
	const charts = new Set<string>();
	const counts = { charts: 0, equations: 0, videos: 0, unknown: 0 };
	for (const p of problems) {
		if (p.kind === "native-chart" || p.kind === "chart") charts.add(`${p.page}:${p.elementId}`);
		else if (p.kind === "math") counts.equations++;
		else if (p.kind === "video") counts.videos++;
		else counts.unknown++;
	}
	counts.charts = charts.size;
	return counts;
}

/** Exports and tells the person: where the file went, or why not. Never throws. */
export async function exportDeck(job: ExportJob): Promise<"exported" | "failed"> {
	const { kit } = job;
	const s = dialogStringsFor(kit.lang());
	const name = exportFileName(job.deckPath);
	try {
		const result = await (job.run ?? exportPptx)(job.deck, { doc: job.doc, lang: kit.lang() });
		const { bytes } = result;
		const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
		const path = await saveIntoVault(kit.vault, { location: job.setting.exportLocation, folder: job.setting.exportFolder, deckPath: job.deckPath }, safeSaveName(name), data);
		kit.notice(s.exported(path, degradedCounts(result.problems), countRiskLinks(job.deck)));
		return "exported";
	} catch (e) {
		if (!(e instanceof SaveProblem)) console.error(`[deckjson] cannot export ${name}`, e);
		const why = e instanceof SaveProblem ? reasonOf(e.problem, kit.lang(), kit.vault.configDir) : e instanceof Error ? e.message : String(e);
		kit.notice(s.exportFailed(name, why));
		return "failed";
	}
}
