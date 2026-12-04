/* Pictures in the text of the JSON panels (K38). A deck's pictures are data: URLs of many kilobytes,
 * which would bury the rest of the text, so the panels show each as a short string
 * `@asset:<key> (<N>KB)`: the key is the content hash of the bytes (the same name a .deck container
 * gives the asset file, so one picture has one key wherever it is used), N is the size in KB. Reading
 * the text back turns each short string into the bytes the deck already has. A key the deck does not
 * have is refused: that text came from another deck, and a broken picture is worse than an error.
 *
 * The older form `@asset:<element id>` is still read, when the id has exactly one picture in the deck. */
import { assetHash, dataUrlDecode } from "../io/asset";
import { arr, cloneJson, isObj, isRec, type Rec } from "./util";

export type PageJsonErrorCode = "notPage" | "noElements" | "badElement" | "tooLarge" | "tooDeep" | "tooMany" | "assetMissing" | "assetAmbiguous" | "mapMissing" | "pageGone";

/** Why a text cannot be applied. The editor words it per `code` (and `params`); `message` is an English
 *  fallback for logs. Reasons that are the engine's own (a JSON syntax error) are not this class. */
export class PageJsonError extends Error {
	readonly code: PageJsonErrorCode;
	readonly params: readonly string[];

	constructor(code: PageJsonErrorCode, ...params: string[]) {
		super(`${code}${params.length ? `: ${params.join(", ")}` : ""}`);
		this.name = "PageJsonError";
		this.code = code;
		this.params = params;
	}
}

/** What a picture is called in an error: an image, a video cover or a page background. */
export type AssetKind = "image" | "cover" | "bg";

/** data: URL -> key. A caller that masks again and again keeps one, so a picture is hashed once. */
export type AssetKeys = Map<string, string>;

const MASK_MIN = 80;
const PREFIX = "@asset:";
const MAP_PREFIX = "@map:";

const maskable = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:") && v.length > MASK_MIN;
const kb = (s: string): string => `${String(Math.round((s.length * 3) / 4 / 1024))}KB`;

function assetKey(u: string, keys: AssetKeys): string {
	let k = keys.get(u);
	if (k === undefined) {
		/* A data: URL that is not base64 (an svg written as text) is hashed as the text it is. */
		const d = dataUrlDecode(u);
		k = assetHash(d ? d.bytes : new TextEncoder().encode(u));
		keys.set(u, k);
	}
	return k;
}

const placeholder = (u: string, keys: AssetKeys): string => `${PREFIX}${assetKey(u, keys)} (${kb(u)})`;

function mapSize(g: unknown): string {
	return `${String(Math.round(JSON.stringify(g).length / 1024))}KB`;
}

/** The text of `root` (a deck, a page, a `{ elements }` or a list of elements) laid out with one space
 *  of indent, pictures and map data shown as short strings. `root` is not changed. */
export function maskedJson(root: unknown, keys: AssetKeys = new Map()): string {
	const o: unknown = cloneJson(root);
	const walk = (els: unknown): void => {
		for (const el of arr(els)) {
			if (!isRec(el)) continue;
			if (el.type === "image" && maskable(el.dataUrl)) el.dataUrl = placeholder(el.dataUrl, keys);
			if (el.type === "video" && maskable(el.cover)) el.cover = placeholder(el.cover, keys);
		}
	};
	const page = (p: unknown): void => {
		if (!isRec(p)) return;
		if (maskable(p.bgImage)) p.bgImage = placeholder(p.bgImage, keys);
		walk(p.elements);
	};
	if (Array.isArray(o)) walk(o);
	else if (isRec(o)) {
		if (Array.isArray(o.pages)) {
			o.pages.forEach(page);
			if (isRec(o.master)) walk(o.master.elements);
		} else if (o.id || o.elements) page(o);
		else walk(o.elements);
		if (isRec(o.maps)) for (const k of Object.keys(o.maps)) if (isObj(o.maps[k])) o.maps[k] = `${MAP_PREFIX}${k} (${mapSize(o.maps[k])})`;
	}
	return JSON.stringify(o, null, 1);
}

interface Asset {
	url: string;
	natW: number;
	natH: number;
}
interface AssetIndex {
	byKey: Map<string, Asset>;
	byId: Map<string, Set<string>>;
}

function indexOf(deck: unknown, keys: AssetKeys): AssetIndex {
	const idx: AssetIndex = { byKey: new Map(), byId: new Map() };
	const add = (url: unknown, holder: string, el?: Rec): void => {
		if (typeof url !== "string" || !url.startsWith("data:")) return;
		const k = assetKey(url, keys);
		let a = idx.byKey.get(k);
		if (!a) idx.byKey.set(k, (a = { url, natW: 0, natH: 0 }));
		if (el && el.type === "image" && Number(el.natW) > 0 && Number(el.natH) > 0 && !a.natW) {
			a.natW = Number(el.natW);
			a.natH = Number(el.natH);
		}
		const set = idx.byId.get(holder) ?? new Set<string>();
		set.add(url);
		idx.byId.set(holder, set);
	};
	const elements = (list: unknown): void => {
		for (const el of arr(list)) {
			if (!isRec(el)) continue;
			if (el.type === "image") add(el.dataUrl, String(el.id), el);
			if (el.type === "video") add(el.cover, String(el.id));
		}
	};
	const d = isRec(deck) ? deck : {};
	if (isRec(d.master)) elements(d.master.elements);
	for (const p of arr(d.pages)) {
		if (!isRec(p)) continue;
		add(p.bgImage, String(p.id));
		elements(p.elements);
	}
	return idx;
}

/** Turns the short strings in `obj` (a deck, a page or a `{ elements }`) back into the pictures and maps
 *  `deck` has, in place. Throws PageJsonError for a string the deck has nothing for. */
export function resolveAssets(obj: unknown, deck: unknown, keys: AssetKeys = new Map()): void {
	let idx: AssetIndex | null = null;
	const back = (v: string, kind: AssetKind): Asset => {
		idx = idx ?? indexOf(deck, keys);
		const key = (v.slice(PREFIX.length).split(" ")[0] ?? "").trim();
		const a = idx.byKey.get(key);
		if (a) return a;
		const urls = idx.byId.get(key);
		const only = urls && urls.size === 1 ? [...urls][0] : undefined;
		if (only !== undefined) return { url: only, natW: 0, natH: 0 };
		throw new PageJsonError(urls ? "assetAmbiguous" : "assetMissing", ...(urls ? [key, String(urls.size)] : [kind, key]));
	};
	const walk = (els: unknown): void => {
		for (const el of arr(els)) {
			if (!isRec(el)) continue;
			if (el.type === "image" && typeof el.dataUrl === "string" && el.dataUrl.startsWith(PREFIX)) {
				const a = back(el.dataUrl, "image");
				el.dataUrl = a.url;
				if (!(Number(el.natW) > 0 && Number(el.natH) > 0) && a.natW) {
					el.natW = a.natW;
					el.natH = a.natH;
				}
			}
			if (el.type === "video" && typeof el.cover === "string" && el.cover.startsWith(PREFIX)) el.cover = back(el.cover, "cover").url;
		}
	};
	const page = (p: unknown): void => {
		if (!isRec(p)) return;
		if (typeof p.bgImage === "string" && p.bgImage.startsWith(PREFIX)) p.bgImage = back(p.bgImage, "bg").url;
		walk(p.elements);
	};
	if (!isRec(obj)) return walk(obj);
	if (Array.isArray(obj.pages)) {
		obj.pages.forEach(page);
		if (isRec(obj.master)) walk(obj.master.elements);
	} else page(obj);
	resolveMaps(obj, deck);
}

function resolveMaps(obj: Rec, deck: unknown): void {
	if (!isRec(obj.maps)) return;
	const have = isRec(deck) && isRec(deck.maps) ? deck.maps : {};
	for (const k of Object.keys(obj.maps)) {
		const v = obj.maps[k];
		if (typeof v !== "string" || !v.startsWith(MAP_PREFIX)) continue;
		if (!Object.prototype.hasOwnProperty.call(have, k)) throw new PageJsonError("mapMissing", k);
		obj.maps[k] = cloneJson(have[k]);
	}
}
