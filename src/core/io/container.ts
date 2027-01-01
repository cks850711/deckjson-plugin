/* The .deck file. On disk it is a zip: `mimetype`, `deck.json`, and `assets/<hash>.<ext>` holding
 * the image bytes. In memory image fields are still data: URLs; the conversion happens only here,
 * at save and open. Older files are plain JSON with the bytes inline and open as they are. Videos are
 * files there too, and in memory are kept outside the deck (media.ts).
 *
 * Bytes in, bytes out: reading and writing the file itself (vault API, file pickers) is the shell's
 * job. Containers written here open in the reference app and the other way round. */
import JSZip from "jszip";
import { DeckError } from "../model/errors";
import { looksLikeAssetRef } from "../model/normalize-media";
import { cloneJson, isObj, type Rec } from "../model/util";
import { ASSET_DIR, assetDataUrl, assetHash, assetSlots, canonicalAsset, sameBytes } from "./asset";
import { base64Encode } from "./base64";
import { mediaFiles, takeMedia, type MediaSink, type MediaSource } from "./media";
import { MIB, readCapped, sizeText, type Budget } from "./zip-read";

export const DECK_MIME = "application/vnd.deckjson.deck";

/* What opening a .deck may unpack (F04). The 64 MiB for deck.json is 100 times the biggest one seen
   (about 0.5 MB; the pictures are separate entries), so no real deck gets near it, while a file
   that unpacks to more stops long before it can fill the memory. The 256 MiB is the same figure a
   merge allows for a file, counts deck.json and every picture together, and also limits an older
   plain-JSON deck, which holds its pictures inline. The pictures become base64 text a third larger,
   so it is also the most the open holds besides that text. */
export const DECK_JSON_MAX_BYTES = 64 * MIB;
export const OPEN_MAX_BYTES = 256 * MIB;
/** The mimetype entry is one short line. */
const MIMETYPE_MAX_BYTES = 1024;

export interface OpenLimits {
	/** The biggest deck.json inside a container. */
	readonly jsonMax: number;
	/** Everything one open unpacks, and the biggest plain-JSON file. */
	readonly totalMax: number;
}

/* Zip entry timestamps. The reference app stamps the current time; a fixed one makes saving the
   same deck twice give the same bytes, which F01 checks and which keeps sync tools from seeing a
   change that is not one. 1980-01-01 is the earliest date a zip entry can hold. */
const ZIP_DATE = new Date(Date.UTC(1980, 0, 1));

export interface Dehydrated {
	/** Copy of the deck with asset fields replaced by file names; `assetMode: "ref"` when any were. */
	readonly deck: Rec;
	/** File name (without `assets/`) -> bytes. Only assets something refers to. */
	readonly assets: Map<string, Uint8Array>;
}

/**
 * Moves data: URLs out of the deck into asset files. Only data: URLs that read back as exactly the
 * same string are moved (canonicalAsset); every other value stays in deck.json as written.
 *
 * A value that is not a data: URL but looks like an asset name (16 hex digits and an extension)
 * would be looked up as a file on the next open. When the deck has one, nothing is moved out and
 * the container is written without `assetMode`, the plain form in which no lookup happens.
 */
export function dehydrate(deck: object): Dehydrated {
	const d = cloneJson(deck) as Rec;
	const slots = assetSlots(d);
	const assets = new Map<string, Uint8Array>();
	delete d.assetMode;
	if (slots.some((s) => !String(s.holder[s.key]).startsWith("data:") && looksLikeAssetRef(String(s.holder[s.key])))) {
		return { deck: d, assets };
	}
	/* A picture used on many pages is decoded and hashed once. Done per use, 40 uses of one 10 MiB
	   picture took seconds at every save and working copy (measured in Node). */
	const done = new Map<string, string | null>();
	for (const s of slots) {
		const value = String(s.holder[s.key]);
		let name = done.get(value);
		if (name === undefined) done.set(value, (name = addAsset(value, assets)));
		if (name !== null) s.holder[s.key] = name;
	}
	if (assets.size) d.assetMode = "ref";
	return { deck: d, assets };
}

/** Puts the bytes of `value` among `assets` and returns their file name; null for a value that stays inline. */
function addAsset(value: string, assets: Map<string, Uint8Array>): string | null {
	const a = canonicalAsset(value);
	if (!a) return null;
	const base = assetHash(a.bytes);
	let name = `${base}.${a.ext}`;
	// Same hash, different bytes: number the newcomer instead of overwriting
	for (let n = 1, prev = assets.get(name); prev && !sameBytes(prev, a.bytes); prev = assets.get(name)) name = `${base}-${n++}.${a.ext}`;
	assets.set(name, a.bytes);
	return name;
}

/** Reads one asset file as base64, or null when the container has no such file. */
export type AssetReader = (name: string) => Promise<string | null>;

/**
 * Turns asset file names back into data: URLs, in place. Only decks with `assetMode: "ref"` are
 * touched. A field is restored when the container has a file of that name; a field that looks like
 * an asset name but has no file is an error (a silently missing picture is worse than a file that
 * will not open). Anything else (a path, a web address, any other text) is left as it is.
 */
export async function hydrate(deck: Rec, read: AssetReader): Promise<Rec> {
	if (deck.assetMode !== "ref") return deck;
	const cache = new Map<string, string>();
	for (const s of assetSlots(deck)) {
		const name = String(s.holder[s.key]);
		if (name.startsWith("data:")) continue;
		let url = cache.get(name);
		if (url === undefined) {
			const b64 = await read(name);
			if (b64 === null) {
				if (looksLikeAssetRef(name)) throw new DeckError("missingAsset", ASSET_DIR + name);
				continue;
			}
			url = assetDataUrl(name, b64);
			cache.set(name, url);
		}
		s.holder[s.key] = url;
	}
	delete deck.assetMode;
	return deck;
}

export interface WriteOptions {
	/** Written as `generator` into deck.json (the reference app writes "DeckJSON <version>"), so a
	 *  file that will not open later says which build wrote it. Left out when not given. */
	readonly generator?: string;
	/** Where the videos the deck names are. Without it, or when it does not have one, the file has the name only. */
	readonly media?: MediaSource | undefined;
}

/** The .deck file for `deck` (the deck itself is not changed). */
export async function deckToBytes(deck: object, options: WriteOptions = {}): Promise<Uint8Array> {
	// The stamp goes in before dehydrate() appends assetMode: open() removes assetMode again, and
	// the next save must find the keys in the same order to give the same bytes
	const src = options.generator === undefined ? deck : { ...deck, generator: options.generator };
	const { deck: d, assets } = dehydrate(src);
	const videos = await mediaFiles(d, options.media);
	const zip = new JSZip();
	const date = ZIP_DATE;
	/* mimetype must be the first entry and stored uncompressed, so its text sits at a fixed offset
	   after the local header and can be sniffed without unzipping. JSZip writes in insertion order.
	   deck.json deflates well (text); images and videos are already compressed, so they are stored. */
	zip.file("mimetype", DECK_MIME, { compression: "STORE", date });
	zip.file("deck.json", JSON.stringify(d, null, 1), { compression: "DEFLATE", date });
	// The folder entry is what JSZip would add on its own (as the reference app's files have), but
	// with the current time; adding it first gives it the fixed date
	if (assets.size + videos.size) zip.file(ASSET_DIR, null, { dir: true, date });
	for (const [name, bytes] of [...assets, ...videos]) zip.file(ASSET_DIR + name, bytes, { compression: "STORE", date });
	return zip.generateAsync({ type: "uint8array" });
}

const isZip = (b: Uint8Array): boolean => b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b;

/* Other tools use the .deck extension for other formats. Saying so up front beats letting the file
   fail later with "pages missing", which reads as "your file is broken". */
async function checkForeign(zip: JSZip): Promise<JSZip.JSZipObject> {
	const mt = zip.file("mimetype");
	if (mt) {
		const s = new TextDecoder().decode(await readCapped(mt, MIMETYPE_MAX_BYTES)).trim();
		if (s && s !== DECK_MIME) throw new DeckError("foreignDeck", s);
	}
	const dj = zip.file("deck.json");
	if (!dj) throw new DeckError(zip.file("manifest.json") ? "manifestJson" : "notContainer");
	return dj;
}

/**
 * Parses a .deck file: a zip container (detected by its first bytes, not the extension; both
 * `.deck` and `.deck.json` names exist) or plain JSON. Returns the raw deck with assets inlined as
 * data: URLs, ready for normalizeDeck(). Throws DeckError for other formats, missing assets and a
 * file that unpacks to more than the limits allow (tooLarge; the unpacking is stopped when it goes
 * over, not measured at the end), and the JSON parser's SyntaxError for broken JSON.
 *
 * The videos go to `media`, and the deck is given the names they have there. Without it they are not
 * looked at: whoever only draws the deck, or only checks that it opens, leaves it out. A deck that is
 * to be saved again or merged needs it, or its videos are lost.
 */
export async function deckFromBytes(data: Uint8Array | ArrayBuffer, limits: Partial<OpenLimits> = {}, media?: MediaSink): Promise<unknown> {
	const lim: OpenLimits = { jsonMax: DECK_JSON_MAX_BYTES, totalMax: OPEN_MAX_BYTES, ...limits };
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	if (!isZip(bytes)) {
		if (bytes.length > lim.totalMax) throw new DeckError("tooLarge", sizeText(lim.totalMax));
		return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
	}
	const zip = await JSZip.loadAsync(bytes);
	const budget: Budget = { total: lim.totalMax, left: lim.totalMax };
	const json = await readCapped(await checkForeign(zip), lim.jsonMax, budget);
	const obj = JSON.parse(new TextDecoder().decode(json)) as unknown;
	// OpenDeck's manifest is also called deck.json, with an entry pointing to an HTML page and no pages
	if (isObj(obj) && !Array.isArray(obj.pages) && typeof obj.entry === "string") throw new DeckError("openDeck", obj.entry);
	if (!isObj(obj)) return obj;
	await hydrate(obj, async (name) => {
		const f = zip.file(ASSET_DIR + name);
		return f ? base64Encode(await readCapped(f, lim.totalMax, budget)) : null;
	});
	if (media) await takeMedia(obj, zip, bytes.length, budget, media);
	return obj;
}
