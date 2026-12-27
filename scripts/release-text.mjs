/* The two texts a build puts around the bundle.
 *
 * The first line names the build. A release build names only the version: the community directory runs
 * `npm run build` itself and compares its main.js with the released one, so nothing in the file may
 * depend on when or where it was built (a time never matches, and the length of a short commit hash
 * depends on the clone). A build that goes into a vault also names the commit and the time, because
 * one version number covers many development builds.
 *
 * The last comment holds the third-party notices. Minifying keeps only the one-line headers some
 * packages have, while the MIT, BSD and Apache licenses ask for their text to travel with the code,
 * and people who install the plugin receive main.js, not node_modules. The same text is committed as
 * THIRD_PARTY_NOTICES.txt; after a dependency update write it again with
 *
 *   node scripts/release-text.mjs
 *
 * tests/review/release-text.test.ts fails while the file and the installed packages differ.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function buildBanner({ version, installed }) {
	const extra = installed ? ` (${installed.commit}), built ${installed.time.toISOString().slice(0, 16)}Z` : "";
	return `/*! DeckJSON plugin ${version}${extra} */`;
}

const RULE = "=".repeat(78);

/* jszip offers MIT or GPLv3 in one file; it is used under MIT, so its file is cut before the GPL. */
function mitPart(text) {
	const at = text.indexOf("\nGPL version 3\n");
	if (at < 0) throw new Error("jszip's license file no longer has the GPL part where it was; review the cut.");
	return text.slice(0, at);
}

/* pako's compression code is a port of zlib and keeps zlib's own license in the header of each file. */
function zlibPart(text) {
	const lines = text.split("\n").filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/ ?/, ""));
	const end = lines.findIndex((l) => l.startsWith("3. This notice may not be removed"));
	if (end < 0) throw new Error("pako's zlib header is not where it was; review the cut.");
	return lines.slice(0, end + 1).join("\n");
}

const PARTS = [
	{ name: "jszip", files: ["LICENSE.markdown"], cut: mitPart, note: "Reads and writes the .deck and .pptx containers. Used under the MIT license. Changed while bundling: see scripts/vendor-patches.mjs." },
	{ name: "pako", files: ["LICENSE"], note: "Compression inside JSZip." },
	{ name: "pako", files: ["lib/zlib/deflate.js"], cut: zlibPart, title: "zlib (ported in pako)" },
	{ name: "pptxgenjs", files: ["LICENSE"], note: "Writes PowerPoint files." },
	{ name: "katex", files: ["LICENSE"], note: "Draws equations; its stylesheet is included, and so are its fonts (next part)." },
	{ title: "KaTeX fonts", text: katexFonts, note: "The fonts equations are drawn with, embedded unmodified. Used under the SIL Open Font License 1.1." },
	{ name: "echarts", files: ["NOTICE", "LICENSE"], note: "Draws charts. Changed while bundling: see scripts/vendor-patches.mjs." },
	{ name: "echarts", files: ["licenses/LICENSE-d3"], title: "d3 (parts of it are in Apache ECharts)" },
	{ name: "zrender", files: ["LICENSE"], note: "Drawing library inside Apache ECharts." },
];

export const NOTICE_PACKAGES = [...new Set(PARTS.flatMap((p) => p.name ?? []))];

/* License texts that no installed package carries, copied from their publishers. */
const licenseFile = (root, name) => readFileSync(join(root, "scripts/licenses", name), "utf8").replace(/\r\n/g, "\n").trimEnd();

/* katex's own LICENSE is about its code; the license of the font files is written inside each of them
 * (name table, IDs 0 and 13), with the font's family name reserved. */
const FONT_FAMILIES = ["AMS", "Caligraphic", "Fraktur", "Main", "Math", "SansSerif", "Script", "Size1", "Size2", "Size3", "Size4", "Typewriter"];

function katexFonts(root) {
	return `Copyright (c) 2009-2010, Design Science, Inc. (<www.mathjax.org>)
Copyright (c) 2014-2018 Khan Academy (<www.khanacademy.org>),
with Reserved Font Names ${FONT_FAMILIES.map((f, i) => (i % 5 === 4 ? "\n" : "") + `KaTeX_${f}`).join(", ").replace(/ \n/g, "\n")}.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://openfontlicense.org

${licenseFile(root, "OFL-1.1.txt")}`;
}

/* Not a package: src/editor/palette-data.ts lists the colours of Open Color. */
const openColor = (root) => `The colour codes on the palette's "Open Color" page (https://github.com/yeun/open-color).

${licenseFile(root, "open-color.txt")}`;

/* Not a package: src/core/model/preset-geom.ts holds data converted from a file of Apache POI, which
 * has it from the ECMA-376 standard. */
const POI = `Apache POI
Copyright 2003-2026 The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (https://www.apache.org/).

The outlines of the preset shapes are converted from presetShapeDefinitions.xml, distributed with
Apache POI under the Apache License, Version 2.0 (the full text is above, under echarts).`;

const ecma = (root) => `presetShapeDefinitions.xml, named above, is part of the standard ECMA-376, Office Open XML File
Formats, published by Ecma International (https://ecma-international.org). This plugin uses it to
implement the preset shapes of that standard. Ecma's notice for its standards:

${licenseFile(root, "ecma.txt")}`;

const DATA_PARTS = [
	{ title: "Open Color (data)", text: openColor },
	{ title: "Apache POI (data)", text: () => POI },
	{ title: "ECMA-376 (data)", text: ecma },
];

const block = (title, note, text) => [RULE, title, ...(note ? [note] : []), RULE, "", text].join("\n");

function part(root, { name, files, cut = (t) => t, note, title, text }) {
	if (text) return block(title, note, text(root));
	const dir = join(root, "node_modules", name);
	const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
	const texts = files.map((f) => cut(readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n")).replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, ""));
	return block(title ?? `${name} ${version}`, note, texts.join("\n\n"));
}

export function noticesText(root) {
	const head = "DeckJSON includes the third-party software listed here. Each part is under its own license.";
	return [head, ...[...PARTS, ...DATA_PARTS].map((p) => part(root, p))].join("\n\n") + "\n";
}

export function noticesComment(root) {
	const text = readFileSync(join(root, "THIRD_PARTY_NOTICES.txt"), "utf8").replace(/\r\n/g, "\n");
	if (text.includes("*/")) throw new Error("THIRD_PARTY_NOTICES.txt contains the end of a comment.");
	return `/*!\n${text}*/`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const root = dirname(dirname(fileURLToPath(import.meta.url)));
	writeFileSync(join(root, "THIRD_PARTY_NOTICES.txt"), noticesText(root));
}
