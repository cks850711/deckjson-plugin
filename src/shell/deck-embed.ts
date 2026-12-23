/* One `![[x.deck]]` in a note, a canvas card or a transcluded note, as the Obsidian component the
 * embed registry expects (see host-internals.ts). The work is in embed-controller.ts. */
import { Component, getLanguage, type App, type TFile } from "obsidian";
import { parseEmbedTarget } from "../core/embed-target";
import type { DrawQueue } from "./draw-queue";
import { EmbedController } from "./embed-controller";

/** What every embed shares with the plugin. */
export interface EmbedDeps {
	readonly app: App;
	readonly queue: DrawQueue;
	/** Embeds alive now, so the plugin can stop them when it unloads (Obsidian keeps the notes open
	 *  and would otherwise keep our components in them). */
	readonly live: Set<DeckEmbed>;
}

/* A prefix of its own for each embed's ids. The slide sits in a shadow root, where ids cannot clash
   with other embeds anyway; the prefix keeps them apart from an editor drawing the same deck. The
   load tag separates embeds drawn before a reload of the plugin from those drawn after. */
const LOAD_TAG = Date.now().toString(36);
let embedsMade = 0;

export class DeckEmbed extends Component {
	private readonly controller: EmbedController;

	constructor(
		private readonly deps: EmbedDeps,
		containerEl: HTMLElement,
		private readonly file: TFile,
		subpath: string,
	) {
		super();
		this.controller = new EmbedController({
			containerEl,
			lang: getLanguage(),
			idPrefix: `deckjson-e${LOAD_TAG}-${++embedsMade}`,
			queue: deps.queue,
			onInserted: (el, cb) => el.onNodeInserted(cb),
			onMigrated: (el, cb) => el.onWindowMigrated(cb),
			readFile: () => deps.app.vault.readBinary(file),
		}, parseEmbedTarget(subpath).page);
	}

	override onload(): void {
		this.deps.live.add(this);
		this.registerEvent(this.deps.app.vault.on("modify", (f) => {
			if (f === this.file) this.controller.fileChanged();
		}));
	}

	/* Obsidian calls this once the embed is in the note, and may call it again when the file changes;
	   the modify listener above already covers that, so later calls do nothing. */
	loadFile(): void {
		this.controller.start();
	}

	override onunload(): void {
		this.controller.stop();
		this.deps.live.delete(this);
	}
}
