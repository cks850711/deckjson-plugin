// K36: every video element gets what it plays from setVideo() (src/core/io/play-video.ts), which refuses lists of addresses.
// This reads the source, so that a new place that does it by itself fails here.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../src");
const GATE = "core/io/play-video.ts";
/** Places that set the `src` of something that is no video: a picture, YouTube's frame, the record in a deck. Each as
 *  often as it is there, so that a video named like one of them is one too many. */
const OTHERS: readonly string[] = [
	"core/model/normalize-media.ts: el.src", "core/render.ts: img.src", "core/render/chart.ts: img.src", "core/render/chart.ts: img.src",
	"core/render/media.ts: img.src", "core/render/media.ts: img.src",
	"core/render/paste-html.ts: setAttribute", "core/render/raster.ts: img.src", "core/render/raster.ts: setAttribute",
	"editor/cell-edit.ts: ce.src", "editor/images.ts: img.src", "editor/present-youtube.ts: src:", "editor/recode.ts: img.src",
	"editor/text-edit.ts: te.src", "editor/video.ts: el.src",
];
const PLAYED = new Set(["src", "srcObject"]);

/** What of `all` is not in OTHERS, or is there more often than in it. */
function beyond(all: readonly string[]): string[] {
	const left = [...OTHERS];
	return all.filter((what) => {
		const at = left.indexOf(what);
		if (at >= 0) left.splice(at, 1);
		return at < 0;
	});
}

/** What in `code` makes an address for a file, or says where an element loads from. */
function found(file: string, code: string): string[] {
	const out: string[] = [];
	const media = /["'`](video|audio|source)["'`]/;
	const visit = (n: ts.Node): void => {
		if ((ts.isIdentifier(n) || ts.isStringLiteralLike(n)) && n.text === "createObjectURL") out.push("createObjectURL");
		if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
			const to = n.left;
			if (ts.isPropertyAccessExpression(to) && PLAYED.has(to.name.text)) out.push(to.getText());
			if (ts.isElementAccessExpression(to) && ts.isStringLiteralLike(to.argumentExpression) && PLAYED.has(to.argumentExpression.text)) out.push(to.getText());
		}
		if (ts.isCallExpression(n)) {
			const args = n.arguments;
			const name = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText();
			if (/^setAttribute(NS)?$/.test(name) && args.some((a) => ts.isStringLiteralLike(a) && a.text === "src")) out.push(name);
			if (/^(h|create\w*|assign)$/.test(name) && args.some((a) => ts.isObjectLiteralExpression(a) && /\bsrc\b["']?\s*[:,}]/.test(a.getText()))) out.push("src:");
			if (/^(h|create\w*)$/.test(name) && args.slice(0, 2).some((a) => media.test(a.getText())) && !/\bsetVideo\(/.test(code)) out.push("media element without setVideo()");
		}
		if (ts.isNewExpression(n) && /\bAudio$/.test(n.expression.getText())) out.push("new Audio");
		ts.forEachChild(n, visit);
	};
	visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true));
	return out.map((what) => `${file}: ${what}`);
}

const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => relative(root, join(root, f)).split("\\").join("/"));

describe("K36 where videos get what they play", () => {
	it("K36 nothing but setVideo() makes an address for a file or sets where a video plays from", () => {
		expect(files).toContain(GATE);
		const all = files.filter((f) => f !== GATE).flatMap((f) => found(f, readFileSync(join(root, f), "utf8")));
		expect(beyond(all)).toEqual([]);
	});

	it("K36 it would see a video that has the name of a picture", () => {
		expect(beyond([...OTHERS, "core/render/media.ts: img.src"])).toEqual(["core/render/media.ts: img.src"]);
	});

	it.each([
		["const u = win.URL.createObjectURL(blob);", "createObjectURL"],
		['win.URL["createObjectURL"](blob);', "createObjectURL"],
		["node.src = address;", "node.src"],
		['node["src"] = address;', 'node["src"]'],
		["node.srcObject = blob;", "node.srcObject"],
		['node.setAttribute("src", address);', "setAttribute"],
		['h(doc, "video", { attrs: { src: address } });', "src:"],
		['doc.createElement("video");', "media element without setVideo()"],
		['doc.createElement("source");', "media element without setVideo()"],
		["new win.Audio(address);", "new Audio"],
		["Object.assign(node, { src: address });", "src:"],
		["Object.assign(node, { muted: true, src });", "src:"],
	])("K36 it would see %s", (code, what) => {
		expect(found("x.ts", code)).toContain(`x.ts: ${what}`);
	});
});
