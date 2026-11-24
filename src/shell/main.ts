import { Plugin } from "obsidian";
import { DeckEmbed } from "./deck-embed";
import { DrawQueue } from "./draw-queue";
import { registerEmbeds } from "./host-internals";

const DECK_EXT = "deck";

export default class DeckJsonPlugin extends Plugin {
	override onload(): void {
		const queue = new DrawQueue(
			() => new Promise((resolve) => window.setTimeout(resolve, 0)),
			(e) => console.error("[deckjson] embed draw failed", e),
		);
		const live = new Set<DeckEmbed>();
		this.register(() => {
			queue.stop();
			for (const embed of Array.from(live)) embed.unload();
		});
		registerEmbeds(this, DECK_EXT, (ctx, file, subpath) => new DeckEmbed({ app: this.app, queue, live }, ctx.containerEl, file, subpath));
	}
}
