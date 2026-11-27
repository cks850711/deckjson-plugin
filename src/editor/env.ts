/* Environment defaults the editor measures itself, through the root's own document. */

const SAMPLE = "0mW中永19";

/** Whether `name` is installed: text drawn in it measures differently from the generic fallback.
 *  False when the document cannot measure text (no canvas backend). */
export function fontAvailable(doc: Document, name: string): boolean {
	const c = doc.createElement("canvas").getContext("2d");
	if (!c) return false;
	const w = (f: string): number => {
		c.font = `400 100px ${f}`;
		return c.measureText(SAMPLE).width;
	};
	return w(`"${name}", monospace`) !== w("monospace") || w(`"${name}", serif`) !== w("serif");
}

/** Default CJK font: the first one installed of the macOS and Windows built-ins, else the common
 *  Linux and Android one. Picked by what is installed, not by guessing from the operating system. */
export function defaultEaFont(doc: Document): string {
	return ["PingFang TC", "Microsoft JhengHei"].find((f) => fontAvailable(doc, f)) ?? "Noto Sans CJK TC";
}
