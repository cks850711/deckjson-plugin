import { PageIndicator } from "../editor/page-indicator";

/** Puts a page indicator into `containerEl`, a host-provided element. */
export function createPageStatus(containerEl: HTMLElement): PageIndicator {
	return new PageIndicator(containerEl.createSpan({ cls: "deckjson-page-status" }));
}
