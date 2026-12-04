/* What the two JSON panels keep between draws (K38). Lives on the editor instance. */
import type { AssetKeys } from "../core/model/json-assets";
import type { JsonSource } from "../core/model/page-json";

export interface JsonState {
	/** The floating page panel, its text area and the node that holds the page's name; null before it is built. */
	panel: HTMLElement | null;
	area: HTMLTextAreaElement | null;
	name: HTMLElement | null;
	/** What the text in the page panel was read from: the page (by id) or the master. Applying writes there. */
	source: JsonSource;
	/** The text was changed by hand since it was read: it is not read over until the person says so. */
	dirty: boolean;
	/** What was marked in the text the last time: the one selected element, and the cell being edited in it. */
	mark: { id: string; cell: string | null };
	/** The whole-deck dialog and its text area. */
	modal: HTMLElement | null;
	viewArea: HTMLTextAreaElement | null;
	/** Hash of each picture the text has hidden, so a picture is hashed once. */
	keys: AssetKeys;
}

export const newJsonState = (): JsonState => ({ panel: null, area: null, name: null, source: { kind: "master" }, dirty: false, mark: { id: "", cell: null }, modal: null, viewArea: null, keys: new Map() });
