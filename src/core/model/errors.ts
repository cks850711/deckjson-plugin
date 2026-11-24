/** Why a deck could not be opened. The editor and the shell show a translated message per `code`;
 *  `params` fills its placeholders. `message` is an English fallback for logs. */
export type DeckErrorCode =
	| "notDeck"
	| "badPage"
	| "badElement"
	| "badParagraph"
	| "badRun"
	| "pageAssetRef"
	| "videoEmbed"
	| "videoAssetRef"
	| "tableShape"
	| "imageData";

const MESSAGES: Readonly<Record<DeckErrorCode, string>> = {
	notDeck: "Not a valid deck (pages are missing)",
	badPage: "Page {0} is not an object",
	badElement: "An element on page {0} is not an object",
	badParagraph: "A paragraph of element {0} is not an object",
	badRun: "A text run of element {0} is not an object",
	pageAssetRef: "The bgImage of page {0} is an asset reference ({1}), but this JSON is not inside a container",
	videoEmbed: "The embed of video {0} is not a YouTube URL that can be parsed",
	videoAssetRef: "The cover of video {0} is an asset reference ({1}), but this JSON is not inside a container",
	tableShape: "Table {0} is missing colW, rowH or cells",
	imageData: "Image {0} is missing dataUrl",
};

export class DeckError extends Error {
	readonly code: DeckErrorCode;
	readonly params: readonly string[];

	constructor(code: DeckErrorCode, ...params: string[]) {
		super(MESSAGES[code].replace(/\{(\d+)\}/g, (m: string, i: string) => params[Number(i)] ?? m));
		this.name = "DeckError";
		this.code = code;
		this.params = params;
	}
}
