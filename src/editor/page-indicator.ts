import { clampPage } from "../core/page";

/** The part of an element this view writes to; a plain object stands in for it in tests. */
export type TextTarget = Pick<HTMLElement, "textContent">;

/** Shows "current / total" in an element owned by one editor instance. */
export class PageIndicator {
	constructor(private readonly target: TextTarget) {}

	show(page: number, pageCount: number): void {
		this.target.textContent = `${clampPage(page, pageCount)} / ${pageCount}`;
	}
}
